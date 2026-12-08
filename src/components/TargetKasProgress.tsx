import { useEffect, useState } from 'react'
import { Target } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { KasTarget } from '../lib/types'

function formatRp(nilai: number): string {
  return `Rp${nilai.toLocaleString('id-ID')}`
}

function formatTanggal(iso: string): string {
  return new Date(`${iso}T00:00:00+07:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/**
 * Progress target kas: saldo kas saat ini dibanding nominal target.
 * Bukan tag per transaksi — label di bawah menjelaskan itu.
 * Tidak tampil kalau tidak ada target aktif.
 */
export default function TargetKasProgress() {
  const [target, setTarget] = useState<KasTarget | null>(null)
  const [saldo, setSaldo] = useState(0)
  const [siap, setSiap] = useState(false)

  useEffect(() => {
    let aktif = true
    async function muat() {
      const [targetRes, transaksiRes] = await Promise.all([
        supabase
          .from('kas_targets')
          .select('*')
          .eq('aktif', true)
          .limit(1)
          .maybeSingle(),
        supabase.from('kas_transaksi').select('jenis, jumlah'),
      ])
      if (!aktif) return
      if (!targetRes.error && targetRes.data) {
        setTarget(targetRes.data as KasTarget)
      }
      if (!transaksiRes.error) {
        const rows = (transaksiRes.data ?? []) as {
          jenis: string
          jumlah: number
        }[]
        const masuk = rows
          .filter((t) => t.jenis === 'masuk')
          .reduce((s, t) => s + t.jumlah, 0)
        const keluar = rows
          .filter((t) => t.jenis === 'keluar')
          .reduce((s, t) => s + t.jumlah, 0)
        setSaldo(masuk - keluar)
      }
      setSiap(true)
    }
    void muat()
    return () => {
      aktif = false
    }
  }, [])

  if (!siap || !target) return null

  const persen = Math.min(
    100,
    Math.max(0, Math.round((saldo / target.nominal) * 100)),
  )

  return (
    <div className="glass p-5">
      <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
        <Target className="h-4 w-4 text-teal-700" aria-hidden />
        Target: {target.nama}
      </p>
      <p className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
        {formatRp(saldo)}{' '}
        <span className="text-lg font-semibold text-[var(--text-muted)]">
          dari {formatRp(target.nominal)}
        </span>
      </p>
      <div
        className="mt-3 h-3 overflow-hidden rounded-full bg-white/70"
        role="progressbar"
        aria-valuenow={persen}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Target ${target.nama}: ${persen} persen tercapai`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#0d9488] to-sky-600 transition-all"
          style={{ width: `${persen}%` }}
        />
      </div>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        {persen}% tercapai
        {target.tenggat ? ` · tenggat ${formatTanggal(target.tenggat)}` : ''}
      </p>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Progress dihitung dari saldo kas saat ini dibanding target — bukan dari
        transaksi yang ditandai.
      </p>
    </div>
  )
}
