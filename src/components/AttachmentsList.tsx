import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, FileImage, Link2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import type { Attachment, AttachmentParentType } from '../lib/types'
import { LoadingSpinner } from './ui'

/** Daftar lampiran (link/gambar) untuk satu tugas atau ulangan. Gambar bisa diperbesar dengan ketuk. */
export default function AttachmentsList({
  parentType,
  parentId,
}: {
  parentType: AttachmentParentType
  parentId: string
}) {
  const [items, setItems] = useState<Attachment[]>([])
  const [memuat, setMemuat] = useState(true)
  const [perbesar, setPerbesar] = useState<Attachment | null>(null)

  const muat = useCallback(async () => {
    setMemuat(true)
    const { data, error } = await supabase
      .from('attachments')
      .select('*')
      .eq('parent_type', parentType)
      .eq('parent_id', parentId)
      .order('created_at', { ascending: true })
    if (!error) setItems((data ?? []) as Attachment[])
    setMemuat(false)
  }, [parentType, parentId])

  useEffect(() => {
    void muat()
  }, [muat])

  useEffect(() => {
    if (!perbesar) return
    const tutup = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPerbesar(null)
    }
    window.addEventListener('keydown', tutup)
    return () => window.removeEventListener('keydown', tutup)
  }, [perbesar])

  if (memuat) {
    return (
      <div className="mt-3">
        <LoadingSpinner label="Memuat lampiran..." />
      </div>
    )
  }
  if (items.length === 0) return null

  const gambar = items.filter((a) => a.tipe === 'gambar')
  const tautan = items.filter((a) => a.tipe === 'link')

  return (
    <div className="mt-3 space-y-3">
      {gambar.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {gambar.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setPerbesar(a)}
              aria-label={`Perbesar gambar: ${a.label ?? 'lampiran'}`}
              className="overflow-hidden rounded-2xl border border-white/70 bg-white/70 transition hover:opacity-90"
            >
              <img
                src={a.url}
                alt={a.label ?? 'Lampiran gambar'}
                loading="lazy"
                className="h-24 w-24 object-cover sm:h-28 sm:w-28"
              />
            </button>
          ))}
        </div>
      )}
      {tautan.map((a) => (
        <a
          key={a.id}
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[44px] items-center gap-2 rounded-2xl bg-white/70 px-3 py-2 text-sm font-semibold text-teal-800 hover:bg-white"
        >
          <Link2 className="h-5 w-5 shrink-0" aria-hidden />
          <span className="truncate">{a.label ?? a.url}</span>
          <ExternalLink className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
        </a>
      ))}
      {perbesar &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={perbesar.label ?? 'Lampiran gambar'}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
            onClick={() => setPerbesar(null)}
          >
            <button
              type="button"
              onClick={() => setPerbesar(null)}
              aria-label="Tutup gambar"
              className="absolute right-4 top-4 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/90 text-[var(--text)]"
            >
              <X className="h-6 w-6" />
            </button>
            <img
              src={perbesar.url}
              alt={perbesar.label ?? 'Lampiran gambar'}
              className="max-h-[85vh] max-w-full rounded-2xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body,
        )}
      {gambar.length > 0 && (
        <p className="flex items-center gap-1.5 text-sm text-[var(--text-muted)]">
          <FileImage className="h-4 w-4" aria-hidden />
          Ketuk gambar untuk memperbesar.
        </p>
      )}
    </div>
  )
}
