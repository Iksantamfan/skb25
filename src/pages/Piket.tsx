import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, Plus, Trash2, User, Users } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { kirimNotifPaksa } from '../lib/push';
import { can, useRoles } from '../lib/roles';
import { gulirKeItem } from '../lib/scroll';
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader, Peringatan } from '../components/ui';
import { HARI_NAMA, hariIni } from './Jadwal';

function isMissingTable(message: string): boolean {
  return message.includes('PGRST205') || message.includes('42P01') || message.includes('does not exist');
}

interface PiketRow {
  id: string;
  hari: number;
  anggota_id: string;
}

interface Profil {
  id: string;
  nama: string;
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] ';

export default function PiketPage() {
  const roles = useRoles();
  const canDo = useCallback((action: string): boolean => can(roles, action), [roles]);
  const bolehUbah = canDo('piket');

  const [rows, setRows] = useState<PiketRow[]>([]);
  const [profil, setProfil] = useState<Profil[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false);
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true;
  }, [status]);
  const [errorMsg, setErrorMsg] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [hari, setHari] = useState('1');
  const [anggotaId, setAnggotaId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [hapusTarget, setHapusTarget] = useState<PiketRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Peringatan bila penyimpanan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setStatus('loading');
    setErrorMsg('');
    const [piketRes, profilRes] = await Promise.all([
      supabase.from('piket').select('*').order('hari', { ascending: true }),
      supabase.from('profiles').select('id, nama, jabatan').order('nama', { ascending: true }),
    ]);
    // Wali Kelas BUKAN siswa: jangan masuk dropdown anggota piket.
    const profilSiswa = ((profilRes.data ?? []) as { id: string; nama: string; jabatan?: string | null }[])
      .filter((p) => (p.jabatan ?? '').trim().toLowerCase() !== 'wali kelas')
      .map((p) => ({ id: p.id, nama: p.nama }));
    if (piketRes.error) {
      if (isMissingTable(piketRes.error.message)) {
        setRows([]);
        setProfil(profilSiswa as Profil[]);
        setStatus('ready');
        return;
      }
      setErrorMsg('Jadwal piket tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
      setStatus('error');
      return;
    }
    if (profilRes.error && !isMissingTable(profilRes.error.message)) {
      setErrorMsg('Daftar anggota tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
      setStatus('error');
      return;
    }
    setRows((piketRes.data ?? []) as PiketRow[]);
    setProfil(profilSiswa as Profil[]);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) void muat();
  }, [muat]);

  const namaById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of profil) map.set(p.id, p.nama);
    return map;
  }, [profil]);

  const perHari = useMemo(() => {
    const map = new Map<number, PiketRow[]>();
    for (const row of rows) {
      const list = map.get(row.hari) ?? [];
      list.push(row);
      map.set(row.hari, list);
    }
    return map;
  }, [rows]);

  const hariIniNum = hariIni();

  function bukaTambah(hariDefault: number) {
    setHari(String(hariDefault));
    setAnggotaId(profil[0]?.id ?? '');
    setFormError('');
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!anggotaId) {
      setFormError('Pilih dulu anggota yang piket.');
      return;
    }
    const sudahAda = rows.some((r) => r.hari === Number(hari) && r.anggota_id === anggotaId);
    if (sudahAda) {
      setFormError('Anggota ini sudah tercatat piket di hari itu.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const { data: baru, error } = await supabase
        .from('piket')
        .insert({ hari: Number(hari), anggota_id: anggotaId })
        .select('id')
        .single();
      if (error) throw new Error(error.message);
      // v10.21: gulir kembali ke baris piket yang baru ditambah.
      const idBaru = (baru as { id: string } | null)?.id ?? null;
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push. Gagal
      // kirim tidak boleh menggagalkan simpan — tampilkan peringatan saja.
      setPeringatanNotif(null);
      const nama = namaById.get(anggotaId) ?? 'Anggota';
      const hasilNotif = await kirimNotifPaksa({
        title: `Piket baru: ${nama} — ${HARI_NAMA[Number(hari) - 1]}`,
        body: `${nama} bertugas piket hari ${HARI_NAMA[Number(hari) - 1]}.`,
        url: '/piket',
      });
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Piket tersimpan, tapi notifikasi gagal terkirim ke HP siswa.');
      }
      setFormOpen(false);
      await muat();
      if (idBaru) gulirKeItem(idBaru);
    } catch (err) {
      setFormError(err instanceof Error ? `Gagal menyimpan: ${err.message}` : 'Gagal menyimpan piket.');
    } finally {
      setSaving(false);
    }
  }

  async function hapus() {
    if (!hapusTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('piket').delete().eq('id', hapusTarget.id);
    setDeleting(false);
    if (error) {
      setErrorMsg('Piket tidak bisa dihapus. Coba lagi.');
      setStatus('error');
      setHapusTarget(null);
      return;
    }
    const target = hapusTarget;
    setPeringatanNotif(null);
    const nama = namaById.get(target.anggota_id) ?? 'Anggota';
    const hasilNotif = await kirimNotifPaksa({
      title: `Piket dihapus: ${nama} — ${HARI_NAMA[target.hari - 1]}`,
      body: `${nama} tidak lagi bertugas piket hari ${HARI_NAMA[target.hari - 1]}.`,
      url: '/piket',
    });
    if (hasilNotif === 'gagal') {
      setPeringatanNotif('Piket terhapus, tapi notifikasi gagal terkirim ke HP siswa.');
    }
    setHapusTarget(null);
    await muat();
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <NotConfigured />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Jadwal Piket"
        description="Siapa yang bertugas membersihkan kelas setiap hari. Piket hari ini ditandai dengan kartu hijau."
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={() => bukaTambah(hariIniNum ?? 1)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Atur piket
            </Button>
          ) : undefined
        }
      />

      {peringatanNotif && (
        <div className="mt-4">
          <Peringatan>{peringatanNotif}</Peringatan>
        </div>
      )}

      {status === 'loading' ? (
        <div className="mt-10">
          <LoadingSpinner label="Memuat jadwal piket..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<Users className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Jadwal piket gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<Users className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title="Belum ada jadwal piket"
            description="Jadwal piket akan muncul di sini setelah pengurus kelas mengaturnya."
            action={bolehUbah ? <Button onClick={() => bukaTambah(hariIniNum ?? 1)}>Atur piket pertama</Button> : undefined}
          />
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HARI_NAMA.map((nama, i) => {
            const h = i + 1;
            const isToday = hariIniNum === h;
            const daftar = perHari.get(h) ?? [];
            return (
              <motion.div
                key={nama}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: i * 0.05 }}
              >
                <Card
                  className={
                    isToday
                      ? 'border-sky-400 bg-emerald-50 '
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text)] ">
                      <CalendarDays className="h-4 w-4 text-[var(--teal)]" aria-hidden="true" />
                      {nama}
                    </h3>
                    {isToday ? <Badge tone="green">Piket hari ini</Badge> : null}
                  </div>
                  {daftar.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--text-muted)] ">
                      Belum ada yang piket hari ini.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {daftar.map((row) => (
                        <li
                          key={row.id}
                          data-item-id={row.id}
                          className="flex items-center gap-2 rounded-xl bg-white/60 border border-white/60 px-3 py-2.5 text-sm font-medium text-[var(--text)] "
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[var(--teal)] ">
                            <User className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            {namaById.get(row.anggota_id) ?? 'Anggota tidak ditemukan'}
                          </span>
                          {bolehUbah ? (
                            <Button
                              variant="ghost"
                             
                              onClick={() => setHapusTarget(row)}
                              aria-label={`Hapus piket ${namaById.get(row.anggota_id) ?? ''}`}
                            >
                              <Trash2 className="h-4 w-4 text-red-600" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                  {bolehUbah ? (
                    <Button variant="secondary" className="mt-3 w-full" onClick={() => bukaTambah(h)}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Tambah anggota
                    </Button>
                  ) : null}
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Atur piket">
        <form onSubmit={simpan} className="space-y-4">
          <div>
            <label htmlFor="piket-hari" className={labelClass}>Hari</label>
            <select id="piket-hari" className={inputClass} value={hari} onChange={(e) => setHari(e.target.value)}>
              {HARI_NAMA.map((nama, i) => (
                <option key={nama} value={i + 1}>{nama}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="piket-anggota" className={labelClass}>Anggota</label>
            {profil.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)] ">
                Belum ada anggota di tabel profiles. Tambahkan anggota dulu sebelum mengatur piket.
              </p>
            ) : (
              <select id="piket-anggota" className={inputClass} value={anggotaId} onChange={(e) => setAnggotaId(e.target.value)}>
                {profil.map((p) => (
                  <option key={p.id} value={p.id}>{p.nama}</option>
                ))}
              </select>
            )}
          </div>
          {formError ? <p className="text-sm text-red-600">{formError}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving || profil.length === 0} className="flex-1">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus piket?">
        <p className="text-sm text-[var(--text-muted)] ">
          {namaById.get(hapusTarget?.anggota_id ?? '') ?? 'Anggota ini'} tidak lagi piket hari{' '}
          {hapusTarget ? HARI_NAMA[hapusTarget.hari - 1] : ''}.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="danger" onClick={() => void hapus()} disabled={deleting} className="flex-1">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {deleting ? 'Menghapus...' : 'Ya, hapus'}
          </Button>
          <Button variant="secondary" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
        </div>
      </Modal>
    </div>
  );
}
