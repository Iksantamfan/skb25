/**
 * Grafik ringan untuk Statistik (v10.39): SVG murni, tanpa dependency
 * chart. Dipakai halaman /dashboard/statistik saja.
 */

export interface SeriBatang {
  nama: string
  warna: string
  nilai: number[]
}

/**
 * Grafik batang berkelompok (SVG): satu kelompok per label, satu batang
 * per seri. Nilai 0 tetap digambar setipis mungkin supaya legenda dan
 * posisi kelompok konsisten.
 */
export function GrafikBatangKelompok({
  label,
  seri,
  labelNilai,
}: {
  label: string[]
  seri: SeriBatang[]
  /** Format angka di atas batang (default: angka polos). */
  labelNilai?: (n: number) => string
}) {
  const LEBAR = 560
  const TINGGI = 230
  const DASAR = 188
  const TINGGI_MAX = 150
  const maks = Math.max(1, ...seri.flatMap((s) => s.nilai))
  const format = labelNilai ?? ((n: number) => String(n))
  if (label.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-[var(--text-muted)]">
        Belum ada data untuk grafik.
      </p>
    )
  }
  const lebarKelompok = LEBAR / label.length
  const lebarBatang = Math.min(
    26,
    (lebarKelompok - 16) / Math.max(1, seri.length),
  )
  const deskripsi = label
    .map(
      (l, i) =>
        `${l}: ${seri.map((s) => `${s.nama} ${s.nilai[i] ?? 0}`).join(', ')}`,
    )
    .join('; ')
  return (
    <div>
      <svg
        viewBox={`0 0 ${LEBAR} ${TINGGI}`}
        className="w-full"
        role="img"
        aria-label={`Grafik batang. ${deskripsi}`}
      >
        {/* Garis dasar */}
        <line x1="0" y1={DASAR} x2={LEBAR} y2={DASAR} stroke="currentColor" strokeOpacity="0.15" strokeWidth="1" />
        {label.map((l, i) => {
          const x0 = i * lebarKelompok
          const lebarGrup = lebarBatang * seri.length
          const xGrup = x0 + (lebarKelompok - lebarGrup) / 2
          return (
            <g key={l}>
              {seri.map((s, j) => {
                const nilai = s.nilai[i] ?? 0
                const tinggi = Math.max(
                  nilai > 0 ? 4 : 0,
                  (nilai / maks) * TINGGI_MAX,
                )
                const x = xGrup + j * lebarBatang
                return (
                  <g key={s.nama}>
                    <rect
                      x={x + 1}
                      y={DASAR - tinggi}
                      width={lebarBatang - 2}
                      height={tinggi}
                      rx="3"
                      fill={s.warna}
                    >
                      <title>{`${s.nama} ${l}: ${format(nilai)}`}</title>
                    </rect>
                    {nilai > 0 && (
                      <text
                        x={x + lebarBatang / 2}
                        y={DASAR - tinggi - 6}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill="currentColor"
                      >
                        {format(nilai)}
                      </text>
                    )}
                  </g>
                )
              })}
              <text
                x={x0 + lebarKelompok / 2}
                y={DASAR + 18}
                textAnchor="middle"
                fontSize="11"
                fill="currentColor"
                opacity="0.7"
              >
                {l}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-4 border-t border-white/60 pt-3 text-sm text-[var(--text-muted)]">
        {seri.map((s) => (
          <span key={s.nama} className="inline-flex items-center gap-1.5">
            <span
              className="h-3 w-3 rounded-sm"
              style={{ backgroundColor: s.warna }}
              aria-hidden
            />
            {s.nama}
          </span>
        ))}
        <span className="ml-auto">Tertinggi: {format(maks)}</span>
      </div>
    </div>
  )
}

/** Satu segmen donat. */
export interface SegmenDonat {
  nama: string
  warna: string
  nilai: number
}

/** Donat SVG (satu lingkaran per segmen, stroke-dasharray). */
export function Donat({
  segmen,
  nilaiTengah,
  labelTengah,
}: {
  segmen: SegmenDonat[]
  nilaiTengah: string
  labelTengah: string
}) {
  const total = segmen.reduce((s, g) => s + g.nilai, 0)
  const R = 62
  const KELILING = 2 * Math.PI * R
  let offset = 0
  const deskripsi =
    total > 0
      ? segmen
          .map(
            (s) =>
              `${s.nama} ${Math.round((s.nilai / total) * 100)}%`,
          )
          .join(', ')
      : 'belum ada data'
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
      <svg
        viewBox="0 0 160 160"
        className="h-40 w-40 shrink-0"
        role="img"
        aria-label={`Diagram donat. ${deskripsi}`}
      >
        <circle
          cx="80"
          cy="80"
          r={R}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.08"
          strokeWidth="26"
        />
        {total > 0 &&
          segmen
            .filter((s) => s.nilai > 0)
            .map((s) => {
              const panjang = (s.nilai / total) * KELILING
              const el = (
                <circle
                  key={s.nama}
                  cx="80"
                  cy="80"
                  r={R}
                  fill="none"
                  stroke={s.warna}
                  strokeWidth="26"
                  strokeDasharray={`${Math.max(panjang - 2, 0)} ${KELILING - Math.max(panjang - 2, 0)}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 80 80)"
                >
                  <title>{`${s.nama}: ${s.nilai.toLocaleString('id-ID')}`}</title>
                </circle>
              )
              offset += panjang
              return el
            })}
        <text
          x="80"
          y="76"
          textAnchor="middle"
          fontSize="17"
          fontWeight="800"
          fill="currentColor"
        >
          {nilaiTengah}
        </text>
        <text
          x="80"
          y="96"
          textAnchor="middle"
          fontSize="11"
          fill="currentColor"
          opacity="0.7"
        >
          {labelTengah}
        </text>
      </svg>
      <ul className="flex w-full flex-col gap-2 text-sm">
        {segmen.map((s) => (
          <li key={s.nama} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-sm"
                style={{ backgroundColor: s.warna }}
                aria-hidden
              />
              {s.nama}
            </span>
            <span className="font-bold">
              {s.nilai.toLocaleString('id-ID')}
              {total > 0 && (
                <span className="ml-1 font-normal text-[var(--text-muted)]">
                  ({Math.round((s.nilai / total) * 100)}%)
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Bilah persen horizontal (div) untuk tugas & polling. */
export function BilahPersen({
  persen,
  warna = '#0d9488',
  label,
}: {
  persen: number
  warna?: string
  label?: string
}) {
  const p = Math.max(0, Math.min(100, Math.round(persen)))
  return (
    <div
      className="h-2.5 w-full overflow-hidden rounded-full bg-black/10"
      role="img"
      aria-label={label ?? `${p}%`}
    >
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${p}%`, backgroundColor: warna }}
      />
    </div>
  )
}
