import { AlertTriangle } from 'lucide-react'
import { JENIS_PERUBAHAN_LABEL, usePerubahanHariIni } from '../lib/perubahanJadwal'
import { labelPaketKelas, type Paket } from '../lib/paket'

/** Banner perubahan jadwal yang berlaku hari ini. Tidak tampil kalau kosong.
 *  Kalau paket/kelas diberikan, hanya perubahan untuk kelas itu (plus yang
 *  berlaku untuk semua kelas) yang tampil. */
export default function PerubahanJadwalBanner({ paket, kelas }: { paket?: Paket; kelas?: string }) {
  const { items, status } = usePerubahanHariIni(paket, kelas)

  if (status !== 'ok' || items.length === 0) return null

  return (
    <div className="space-y-3" role="status">
      {items.map((p) => {
        const jam =
          p.jam_mulai && p.jam_selesai
            ? `${p.jam_mulai.slice(0, 5)}–${p.jam_selesai.slice(0, 5)}`
            : null
        return (
          <div
            key={p.id}
            className="rounded-2xl border border-amber-300/70 bg-amber-50/90 p-4 text-sm text-amber-900 backdrop-blur"
          >
            <p className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
              {JENIS_PERUBAHAN_LABEL[p.jenis]}
              {p.mapel ? ` — ${p.mapel}` : ''}
              {jam ? ` (${jam})` : ''}
              {p.paket && p.kelas ? ` · ${labelPaketKelas(p.paket, p.kelas)}` : ' · Semua kelas'}
            </p>
            {p.guru ? <p className="mt-1">Guru pengganti: {p.guru}</p> : null}
            {p.catatan ? <p className="mt-1">{p.catatan}</p> : null}
          </div>
        )
      })}
    </div>
  )
}
