import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Search, X } from 'lucide-react'

// Layar saat Supabase belum dikonfigurasi. Dipakai semua halaman.
export function NotConfigured() {
  return (
    <div className="glass mx-auto max-w-lg p-6 text-center">
      <h2 className="font-display text-xl font-bold">Belum terhubung ke Supabase</h2>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        Website ini butuh koneksi Supabase untuk menampilkan data kelas. Isi
        file .env di folder utama project dengan dua baris ini, lalu jalankan
        ulang server:
      </p>
      <pre className="mt-4 overflow-x-auto rounded-xl bg-[var(--surface-muted)] p-3 text-left text-xs leading-relaxed">
        VITE_SUPABASE_URL=https://namaproject.supabase.co{'\n'}
        VITE_SUPABASE_ANON_KEY=kunci-anon-dari-dashboard-supabase
      </pre>
      <p className="mt-3 text-sm text-[var(--text-muted)]">
        URL dan anon key ada di Dashboard Supabase, menu Settings, bagian API.
      </p>
    </div>
  )
}

export function Card({
  className = '',
  children,
  ...rest
}: {
  className?: string
  children: ReactNode
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`glass p-5 ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-r from-[#0d9488] to-sky-600 text-white shadow-lg shadow-teal-900/20 hover:from-[#0f766e] hover:to-sky-700',
  secondary:
    'bg-white/60 text-[var(--text)] border border-white/70 backdrop-blur hover:bg-white/85 shadow-sm',
  danger: 'bg-gradient-to-r from-red-500 to-rose-600 text-white shadow-lg shadow-rose-900/20 hover:from-red-600 hover:to-rose-700',
  ghost: 'bg-transparent text-[var(--text)] hover:bg-white/60',
}

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs min-h-9',
  md: 'px-4 py-2 text-sm min-h-11',
  lg: 'px-5 py-3 text-base min-h-12',
  // v10.65: tombol ikon saja (lingkaran 44px) — dipakai /ai.
  icon: 'h-11 w-11 p-0',
}

export function Button({
  variant = 'primary',
  size = 'md',
  onClick,
  type = 'button',
  disabled = false,
  className = '',
  children,
  id,
  'aria-label': ariaLabel,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  onClick?: () => void
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  className?: string
  children: ReactNode
  id?: string
  'aria-label'?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      id={id}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
    >
      {children}
    </button>
  )
}

type BadgeTone = 'green' | 'amber' | 'red' | 'slate' | 'blue'

const BADGE_TONES: Record<BadgeTone, string> = {
  green: 'bg-emerald-100 text-emerald-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
  slate: 'bg-white/70 text-[var(--text-muted)]',
  blue: 'bg-sky-100 text-sky-800',
}

export function Badge({
  tone = 'slate',
  children,
  className = '',
}: {
  tone?: BadgeTone
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-white/60 ${BADGE_TONES[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  // Portal ke document.body: modal harus lepas dari stacking context
  // pembungkus konten (relative z-10 di Layout) supaya z-50-nya benar-benar
  // di atas nav bawah (z-40). Tanpa portal, tombol di bawah modal ketutup nav.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#10262b]/45 backdrop-blur-sm md:items-center md:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="glass max-h-[85vh] w-full overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:max-w-lg"
        data-lenis-prevent
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/60 text-[var(--text-muted)] hover:bg-white/90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[28px] border-2 border-dashed border-white/80 bg-white/35 px-6 py-12 text-center backdrop-blur-xl">
      {icon ? (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/70 text-[var(--teal)] shadow-sm">
          {icon}
        </div>
      ) : null}
      <h3 className="font-display text-base font-bold">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-sm text-sm text-[var(--text-muted)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function LoadingSpinner({ label }: { label?: string }) {
  // Skeleton shimmer (v10.63): pengganti spinner + teks "Memuat...".
  // Label dipertahankan sebagai aria-label (pembaca layar) dan tidak
  // lagi tampil sebagai teks — semua pemakaian lama langsung jadi skeleton.
  return (
    <div
      className="space-y-3 py-6"
      role="status"
      aria-live="polite"
      aria-label={label ?? 'Memuat...'}
    >
      <div className="skeleton h-6 w-1/3" />
      <div className="skeleton h-4 w-full" />
      <div className="skeleton h-4 w-5/6" />
      <div className="skeleton h-4 w-2/3" />
    </div>
  )
}

// Banner peringatan kuning (v10.20): dipakai saat penyimpanan berhasil
// tapi notifikasi push paksa gagal terkirim — datanya aman, hanya
// pemberitahuannya yang tidak sampai. Jangan dipakai untuk error simpan.
export function Peringatan({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
    >
      {children}
    </p>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative w-full">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
      <input
        type="search"
        data-search
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? 'Cari...'}
        aria-label={placeholder ?? 'Cari'}
        className="w-full rounded-xl border border-white/70 bg-white/70 py-2.5 pl-10 pr-4 text-sm text-[var(--text)] backdrop-blur placeholder:text-[var(--text-muted)] focus:border-[var(--teal)] focus:outline-none focus:ring-2 focus:ring-teal-600/25"
      />
    </div>
  )
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div
      data-reveal
      className="mb-5 flex scroll-mt-24 flex-wrap items-start justify-between gap-3"
    >
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight md:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 text-sm text-[var(--text-muted)]">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}
