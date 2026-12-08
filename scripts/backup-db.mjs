#!/usr/bin/env node
/**
 * Backup database skb25 (Supabase) ke file JSON di workspace.
 *
 *   node scripts/backup-db.mjs                 -> backup ke backups/<tanggal>/
 *   node scripts/backup-db.mjs --restore <dir> -> pulihkan dari backups/<tanggal>/
 *
 * Yang dicadangkan: SEMUA tabel skema public KECUALI tabel snapshot
 * *_backup_* (itu salinan lama, bukan data live). Schema (DDL) TIDAK
 * ikut — schema didefinisikan oleh supabase/migrations/ di repo ini.
 * Akun Auth (auth.users, login Google siswa) TIDAK ikut — yang ikut
 * hanya ikatannya di member_logins; siswa yang akun Auth-nya hilang
 * bisa klaim ulang namanya lewat /pilih-nama.
 *
 * PERINGATAN: file backup berisi data sensitif (no_hp, email allowlist,
 * kunci push). Folder backups/ ada di .gitignore — JANGAN pernah
 * meng-commit atau membagikannya. Backup hanya tersimpan lokal di VM.
 *
 * Restore: INSERT ... ON CONFLICT DO NOTHING per tabel (idempotent —
 * baris yang sudah ada dilewati). created_by yang menunjuk akun Auth
 * yang sudah tidak ada di-NULL-kan dulu (FK created_by -> auth.users).
 * Urutan restore menghormati FK (profiles dulu, lalu polling/tugas/
 * pengumuman, baru tabel anak).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const CLIENT = '/home/hatch/workspace/custom-connectors/custom.supabase-mgmt/bin/client.py'
const REF = 'skb25-new-project-ref'
const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_ROOT = path.join(ROOT, 'backups')

// Urutan restore (induk dulu, anak belakangan). Tabel yang tidak ada di
// daftar ini dipulihkan belakangan, alfabetis.
const URUTAN = [
  'profiles', 'polling', 'polling_opsi', 'tugas', 'pengumuman', 'materi',
  'galeri', 'jadwal_pelajaran', 'jadwal_perubahan', 'piket', 'struktur',
  'aturan', 'tautan', 'site_settings', 'kas_targets', 'user_roles',
  'member_logins', 'member_email_allowlist', 'kas_iuran', 'kas_transaksi',
  'kas_log', 'polling_suara', 'tugas_selesai', 'tugas_selesai_perangkat',
  'pengumuman_baca', 'kelompok_presentasi', 'kritik_saran', 'ulangan',
  'attachments', 'push_subscriptions', 'push_broadcast_log',
  'push_subscription_log', 'reminder_log',
]

function runSql(sql) {
  const out = execFileSync(
    'python3',
    [CLIENT, 'run-sql', '--ref', REF, '--sql', sql],
    { encoding: 'utf8', timeout: 120_000 },
  )
  return JSON.parse(out)
}

function daftarTabel() {
  const r = runSql(
    "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name not like '%_backup_%' order by table_name",
  )
  return r.result.map((x) => x.table_name)
}

function kolomTabel(tabel) {
  const r = runSql(
    `select column_name, data_type from information_schema.columns where table_schema='public' and table_name='${tabel}' order by ordinal_position`,
  )
  return r.result.map((x) => ({ nama: x.column_name, tipe: x.data_type }))
}

function tanggalHariIni() {
  // Tanggal WIB (UTC+7), bukan UTC — supaya nama folder cocok dengan
  // tanggal yang dilihat Iksan.
  const d = new Date(Date.now() + 7 * 3600_000)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`
}

function backup() {
  const tgl = tanggalHariIni()
  const dir = path.join(OUT_ROOT, tgl)
  fs.mkdirSync(dir, { recursive: true })
  const tabels = daftarTabel()
  const manifest = { tanggal: tgl, dibuat: new Date().toISOString(), tabels: {} }
  for (const t of tabels) {
    const r = runSql(
      `select coalesce(json_agg(x),'[]'::json) as j from (select * from public."${t}") x`,
    )
    const rows = r.result[0]?.j ?? []
    fs.writeFileSync(path.join(dir, `${t}.json`), JSON.stringify(rows))
    manifest.tabels[t] = rows.length
    console.log(`${t}: ${rows.length} baris`)
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`SELESAI -> ${dir}`)
  console.log('JANGAN commit folder backups/ (data sensitif, sudah di .gitignore).')
}

function kutip(v, tipe) {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v) || (typeof v === 'object' && v !== null)) {
    // json/jsonb atau kolom array: kirim sebagai literal JSON + cast.
    const s = JSON.stringify(v).replace(/'/g, "''")
    if (tipe === 'ARRAY') return `'${s}'`
    return `'${s}'::jsonb`
  }
  const s = String(v).replace(/'/g, "''")
  if (tipe === 'json' || tipe === 'jsonb') return `'${s}'::jsonb`
  return `'${s}'`
}

function restore(dirArg) {
  const dir = path.resolve(dirArg)
  if (!fs.existsSync(dir)) {
    console.error(`Folder tidak ada: ${dir}`)
    process.exit(1)
  }
  // ID akun Auth yang masih ada — created_by yang menunjuk akun yang
  // sudah tidak ada di-NULL-kan (FK created_by -> auth.users).
  let idAuth = new Set()
  try {
    const r = runSql('select id from auth.users')
    idAuth = new Set((r.result ?? []).map((x) => x.id))
  } catch (e) {
    console.log('Tidak bisa membaca auth.users (lanjut tanpa cek created_by).')
  }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'manifest.json')
  const tabels = files.map((f) => f.replace('.json', ''))
  tabels.sort((a, b) => {
    const ia = URUTAN.indexOf(a)
    const ib = URUTAN.indexOf(b)
    if (ia === -1 && ib === -1) return a.localeCompare(b)
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })
  let total = 0
  for (const t of tabels) {
    const rows = JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), 'utf8'))
    if (!rows.length) {
      console.log(`${t}: 0 baris (lewat)`)
      continue
    }
    const koloms = kolomTabel(t)
    const namaKolom = koloms.map((k) => k.nama)
    const tipeKolom = Object.fromEntries(koloms.map((k) => [k.nama, k.tipe]))
    // Hanya kolom yang masih ada di schema saat ini yang dipulihkan.
    const pakai = namaKolom.filter((c) => c in (rows[0] ?? {}))
    let dibuatUlang = 0
    // Sisipkan per 100 baris.
    for (let i = 0; i < rows.length; i += 100) {
      const potong = rows.slice(i, i + 100)
      const values = potong
        .map((r) => {
          const vals = pakai.map((c) => {
            let v = r[c]
            if (c === 'created_by' && v != null && idAuth.size > 0 && !idAuth.has(v)) {
              v = null // penulis sudah tidak ada di Auth
              dibuatUlang++
            }
            return kutip(v, tipeKolom[c])
          })
          return `(${vals.join(', ')})`
        })
        .join(',\n')
      const sql =
        `insert into public."${t}" (${pakai.map((c) => `"${c}"`).join(', ')}) values\n${values}\non conflict do nothing`
      runSql(sql)
    }
    total += rows.length
    console.log(`${t}: ${rows.length} baris dipulihkan${dibuatUlang ? ` (${dibuatUlang} created_by di-NULL-kan)` : ''}`)
  }
  console.log(`SELESAI: ${total} baris dari ${dir}`)
}

const [,, mode, arg] = process.argv
if (mode === '--restore') {
  if (!arg) {
    console.error('Pakai: node scripts/backup-db.mjs --restore backups/<tanggal>')
    process.exit(1)
  }
  restore(arg)
} else if (mode) {
  console.error('Pakai: node scripts/backup-db.mjs [--restore backups/<tanggal>]')
  process.exit(1)
} else {
  backup()
}
