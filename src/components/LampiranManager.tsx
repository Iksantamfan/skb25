import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { ExternalLink, ImagePlus, Link2, Trash2, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Attachment, AttachmentParentType } from '../lib/types'
import { kecilkanGambarLampiran } from '../lib/kecilkanGambar'
import { Button, EmptyState, LoadingSpinner, Modal } from './ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)]'

function buatIdUnik(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.floor(Math.random() * 1e9)}`
}

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

/**
 * Modal admin untuk mengelola lampiran satu tugas atau ulangan:
 * tambah link, unggah gambar (dikecilkan di klien, target <500KB),
 * hapus lampiran (dengan konfirmasi).
 */
export default function LampiranManager({
  open,
  onClose,
  parentType,
  parentId,
  judulInduk,
}: {
  open: boolean
  onClose: () => void
  parentType: AttachmentParentType
  parentId: string
  judulInduk: string
}) {
  const [items, setItems] = useState<Attachment[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (!memuat && !gagal) sudahMuat.current = true
  }, [memuat, gagal])
  const [labelLink, setLabelLink] = useState('')
  const [urlLink, setUrlLink] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [menyimpanLink, setMenyimpanLink] = useState(false)
  const [mengunggah, setMengunggah] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [hapusTarget, setHapusTarget] = useState<Attachment | null>(null)
  const [menghapus, setMenghapus] = useState(false)
  const inputFileRef = useRef<HTMLInputElement | null>(null)

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setMemuat(true)
    setGagal(null)
    const { data, error } = await supabase
      .from('attachments')
      .select('*')
      .eq('parent_type', parentType)
      .eq('parent_id', parentId)
      .order('created_at', { ascending: true })
    if (error) {
      setGagal(pesanError(error))
      setItems([])
    } else {
      setItems((data ?? []) as Attachment[])
    }
    setMemuat(false)
  }, [parentType, parentId])

  useEffect(() => {
    if (open) void muat()
  }, [open, muat])

  async function tambahLink(e: React.FormEvent) {
    e.preventDefault()
    const url = urlLink.trim()
    if (!url.startsWith('https://')) {
      setFormError('URL harus diawali https://')
      return
    }
    setMenyimpanLink(true)
    setFormError(null)
    try {
      const { error } = await supabase.from('attachments').insert({
        parent_type: parentType,
        parent_id: parentId,
        tipe: 'link',
        url,
        label: labelLink.trim() || null,
      })
      if (error) throw error
      setLabelLink('')
      setUrlLink('')
      await muat()
    } catch (err) {
      setFormError(`Gagal menyimpan tautan: ${pesanError(err)}`)
    } finally {
      setMenyimpanLink(false)
    }
  }

  async function unggahGambar(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setUploadError('Pilih file gambar (JPG/PNG).')
      return
    }
    setUploadError(null)
    setMengunggah(true)
    try {
      const blob = await kecilkanGambarLampiran(file)
      const namaFile = `${buatIdUnik()}.jpg`
      const { error: upErr } = await supabase.storage
        .from('lampiran')
        .upload(namaFile, blob, { contentType: 'image/jpeg', upsert: false })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('lampiran').getPublicUrl(namaFile)
      const { error } = await supabase.from('attachments').insert({
        parent_type: parentType,
        parent_id: parentId,
        tipe: 'gambar',
        url: pub.publicUrl,
        label: file.name.replace(/\.[^.]+$/, ''),
      })
      if (error) throw error
      await muat()
    } catch (err) {
      setUploadError(`Gagal mengunggah gambar: ${pesanError(err)}`)
    } finally {
      setMengunggah(false)
    }
  }

  async function hapus() {
    if (!hapusTarget) return
    setMenghapus(true)
    const { error } = await supabase
      .from('attachments')
      .delete()
      .eq('id', hapusTarget.id)
    setMenghapus(false)
    if (error) {
      setGagal(pesanError(error))
      return
    }
    setHapusTarget(null)
    await muat()
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Lampiran — ${judulInduk}`}
      >
        {memuat ? (
          <LoadingSpinner label="Memuat lampiran..." />
        ) : gagal ? (
          <EmptyState
            title="Gagal memuat lampiran"
            description={gagal}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        ) : (
          <div className="space-y-4">
            {items.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                Belum ada lampiran. Tambah tautan atau gambar di bawah.
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-white/70 px-3 py-2"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                      {a.tipe === 'gambar' ? (
                        <img
                          src={a.url}
                          alt={a.label ?? 'Lampiran gambar'}
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <Link2 className="h-5 w-5 shrink-0 text-teal-700" aria-hidden />
                      )}
                      <span className="truncate">{a.label ?? a.url}</span>
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Buka ${a.label ?? 'lampiran'} di tab baru`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 hover:bg-white"
                      >
                        <ExternalLink className="h-5 w-5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setHapusTarget(a)}
                        aria-label={`Hapus lampiran ${a.label ?? ''}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={(e) => void tambahLink(e)} className="space-y-3 border-t border-white/60 pt-4">
              <p className="text-sm font-bold">Tambah tautan</p>
              <div>
                <label htmlFor="lampiran-label" className={labelClass}>Label</label>
                <input
                  id="lampiran-label"
                  type="text"
                  value={labelLink}
                  onChange={(e) => setLabelLink(e.target.value)}
                  className={inputClass}
                  placeholder="cth. Soal latihan Bab 3"
                />
              </div>
              <div>
                <label htmlFor="lampiran-url" className={labelClass}>URL (https://)</label>
                <input
                  id="lampiran-url"
                  type="url"
                  value={urlLink}
                  onChange={(e) => setUrlLink(e.target.value)}
                  className={inputClass}
                  placeholder="https://..."
                />
              </div>
              {formError && (
                <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                  {formError}
                </p>
              )}
              <Button type="submit" disabled={menyimpanLink}>
                {menyimpanLink ? 'Menyimpan...' : 'Tambah tautan'}
              </Button>
            </form>

            <div className="border-t border-white/60 pt-4">
              <p className="text-sm font-bold">Tambah gambar</p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Gambar dikecilkan otomatis (sisi maks 1600px, target di bawah 500KB).
              </p>
              <input
                ref={inputFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void unggahGambar(e)}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => inputFileRef.current?.click()}
                disabled={mengunggah}
                className="mt-2"
              >
                <ImagePlus className="h-5 w-5" />
                {mengunggah ? 'Mengunggah...' : 'Pilih gambar'}
              </Button>
              {uploadError && (
                <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                  {uploadError}
                </p>
              )}
              {mengunggah && (
                <p className="mt-2 flex items-center gap-2 text-sm text-[var(--text-muted)]">
                  <Upload className="h-4 w-4 animate-pulse" aria-hidden />
                  Mengecilkan dan mengunggah gambar...
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={hapusTarget !== null}
        onClose={() => setHapusTarget(null)}
        title="Hapus lampiran?"
      >
        <p className="text-sm leading-relaxed">
          Lampiran <strong>{hapusTarget?.label ?? hapusTarget?.url}</strong> akan
          dihapus. Tindakan ini tidak bisa dibatalkan.
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="danger" onClick={() => void hapus()} disabled={menghapus}>
            {menghapus ? 'Menghapus...' : 'Hapus'}
          </Button>
          <Button variant="ghost" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
        </div>
      </Modal>
    </>
  )
}
