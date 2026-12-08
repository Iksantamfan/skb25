import type { ReactNode } from 'react'

export function SectionHeading({
  eyebrow,
  title,
  description,
  aksi,
}: {
  eyebrow?: string
  title: string
  description?: string
  /** Elemen kecil di samping judul. */
  aksi?: ReactNode
}) {
  return (
    <div data-reveal className="mb-6 max-w-2xl">
      {eyebrow ? (
        <p className="mb-2 text-[13px] font-semibold text-[var(--text-muted)]">
          {eyebrow}
        </p>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[34px] font-bold leading-tight tracking-[-0.02em] text-[var(--text)]">
          {title}
        </h2>
        {aksi ? <div className="shrink-0 pt-1.5">{aksi}</div> : null}
      </div>
      {description ? (
        <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-muted)]">
          {description}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Pembatas netral antar isi (bukan garis emas). Dipertahankan sebagai export
 * karena seksi lain masih mengimpornya; pemakaian baru sebaiknya memakai
 * class .glass-divider atau jarak antar-seksi saja.
 */
export function GoldDivider() {
  return (
    <div
      aria-hidden="true"
      className="glass-divider my-2 w-full"
    />
  )
}
