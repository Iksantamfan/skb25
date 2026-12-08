import { KELAS_LABEL, KELAS_PER_PAKET, PAKET_LABEL, PAKET_LIST, type Paket } from '../lib/paket'

interface Props {
  paket: Paket
  kelas: string
  onPaket: (paket: Paket) => void
  onKelas: (kelas: string) => void
}

const pillAktif =
  'border-teal-700 bg-teal-700 text-white'
const pillMati =
  'border-white/75 bg-white/40 text-[var(--text-muted)] hover:border-teal-700/50'

/** Pemilih paket + kelas untuk halaman jadwal (dipakai di Jadwal, Beranda, Dashboard, Layar). */
export default function PemilihPaketKelas({ paket, kelas, onPaket, onKelas }: Props) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pilih paket">
        {PAKET_LIST.map((p) => {
          const aktif = paket === p
          return (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={aktif}
              onClick={() => onPaket(p)}
              className={`flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                aktif ? pillAktif : pillMati
              }`}
            >
              {PAKET_LABEL[p]}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pilih kelas">
        {KELAS_PER_PAKET[paket].map((k) => {
          const aktif = kelas === k
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={aktif}
              onClick={() => onKelas(k)}
              className={`flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                aktif ? pillAktif : pillMati
              }`}
            >
              {KELAS_LABEL[k]}
            </button>
          )
        })}
      </div>
    </div>
  )
}
