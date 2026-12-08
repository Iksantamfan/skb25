import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  MAKS_GAMBAR_PER_ITEM,
  jalurGambarItem,
  kecilkanGambar,
  validasiFileGambar,
} from '../lib/gambar'
import { Button } from './ui'
import PratinjauFoto from './PratinjauFoto'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

/**
 * Hapus file gambar lama dari bucket 'lampiran' (best-effort).
 * Dipakai form induk setelah simpan berhasil, bila ada gambar yang
 * dihapus dari daftar. TIDAK PERNAH melempar: hapus lampiran di
 * Storage hanya diizinkan admin (migrasi 039/S13) — sekretaris/ketua
 * yang menghapus gambar akan gagal menghapus file lama, dan itu
 * tidak boleh menggagalkan simpan. File lama yang tertinggal menjadi
 * orphan yang tidak berbahaya (tidak dirujuk baris mana pun).
 */
export async function hapusFileLampiranDariUrl(url: string | null): Promise<void> {
  if (!url) return
  const cocok = url.match(/\/storage\/v1\/object\/public\/lampiran\/(.+)$/)
  if (!cocok) return
  try {
    await supabase.storage.from('lampiran').remove([decodeURIComponent(cocok[1])])
  } catch (err) {
    console.warn(
      'File lampiran gagal dihapus:',
      err instanceof Error ? err.message : err,
    )
  }
}

/**
 * Pemilih BANYAK gambar untuk satu tugas/materi (v10.42, maks 10).
 * Menggantikan GambarItemPicker (satu gambar, v10.34). Pola sama:
 * pilih dari galeri HP (input file native, boleh banyak) -> validasi
 * jenis/ukuran -> kecilkan di klien (maks 1600px, JPEG 0.85) ->
 * unggah ke bucket 'lampiran' (folder per item) -> URL publik
 * langsung dipakai form.
 *
 * - jenis + itemId: menentukan folder Storage (tugas/<id>/ atau
 *   materi/<id>/). Untuk item baru, induk mengoper id UUID yang sudah
 *   dibuat di klien (dipakai juga sebagai id baris saat insert).
 * - nilai: daftar URL gambar saat ini (boleh kosong). Foto pertama
 *   jadi sampul (ditulis juga ke kolom gambar_url lama saat simpan).
 * - onPilih(daftar): dipanggil dengan daftar baru setelah upload
 *   berhasil atau setelah satu foto dihapus dari grid.
 * - onMengunggah(mengunggah): status upload, supaya form induk bisa
 *   menonaktifkan tombol Simpan selama upload berjalan.
 * - Ketuk pratinjau membuka lightbox (PratinjauFoto): foto utuh tanpa
 *   crop, geser prev/next + swipe, tutup jelas.
 *
 * File lama tidak dihapus di sini — form induk membersihkannya saat
 * simpan berhasil (hapusFileLampiranDariUrl untuk tiap URL yang
 * hilang dari daftar). Bila pengguna membatalkan modal setelah
 * memilih gambar, file yang sudah terunggah menjadi orphan (sama
 * seperti pola form Galeri).
 */
export default function GambarGaleriPicker({
  jenis,
  itemId,
  nilai,
  onPilih,
  onMengunggah,
}: {
  jenis: 'tugas' | 'materi'
  itemId: string
  nilai: string[]
  onPilih: (daftar: string[]) => void
  onMengunggah?: (mengunggah: boolean) => void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [mengunggah, setMengunggah] = useState(false)
  const [progres, setProgres] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pratinjau, setPratinjau] = useState<number | null>(null)

  const penuh = nilai.length >= MAKS_GAMBAR_PER_ITEM

  const pilihGambar = async (e: ChangeEvent<HTMLInputElement>) => {
    const dipilih = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (dipilih.length === 0 || mengunggah) return
    const sisa = MAKS_GAMBAR_PER_ITEM - nilai.length
    if (sisa <= 0) {
      setError(`Maksimal ${MAKS_GAMBAR_PER_ITEM} foto per ${jenis}.`)
      return
    }
    const antre = dipilih.slice(0, sisa)
    if (dipilih.length > sisa) {
      setError(
        `Maksimal ${MAKS_GAMBAR_PER_ITEM} foto — hanya ${sisa} foto pertama yang ditambahkan.`,
      )
    } else {
      setError(null)
    }
    for (const file of antre) {
      const tidakSah = validasiFileGambar(file)
      if (tidakSah) {
        setError(tidakSah)
        return
      }
    }
    setMengunggah(true)
    onMengunggah?.(true)
    try {
      const terunggah: string[] = []
      for (let i = 0; i < antre.length; i++) {
        setProgres(`Mengunggah foto ${i + 1} dari ${antre.length}...`)
        const blob = await kecilkanGambar(antre[i])
        const jalur = jalurGambarItem(jenis, itemId)
        const { error: upErr } = await supabase.storage
          .from('lampiran')
          .upload(jalur, blob, { contentType: 'image/jpeg', upsert: false })
        if (upErr) throw upErr
        const { data: pub } = supabase.storage.from('lampiran').getPublicUrl(jalur)
        terunggah.push(pub.publicUrl)
      }
      onPilih([...nilai, ...terunggah])
    } catch (err) {
      setError(`Gagal mengunggah gambar: ${pesanError(err)}`)
    } finally {
      setProgres('')
      setMengunggah(false)
      onMengunggah?.(false)
    }
  }

  const hapusFoto = (indeks: number) => {
    setError(null)
    onPilih(nilai.filter((_, i) => i !== indeks))
  }

  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-[var(--text)]">
        Foto (opsional) — {nilai.length} dari {MAKS_GAMBAR_PER_ITEM} foto
      </span>
      {nilai.length > 0 && (
        <div className="mb-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {nilai.map((url, i) => (
            <div key={url + i} className="relative">
              <button
                type="button"
                onClick={() => setPratinjau(i)}
                aria-label={`Lihat besar foto ${i + 1} dari ${nilai.length}`}
                className="block h-24 w-full cursor-zoom-in"
              >
                {/* Tanpa crop: tinggi tetap, lebar mengikuti rasio asli. */}
                <img
                  src={url}
                  alt={`Pratinjau foto ${i + 1}`}
                  className="h-24 w-full rounded-xl bg-white/60 object-contain"
                />
              </button>
              {i === 0 && (
                <span className="absolute bottom-1 left-1 rounded-full bg-teal-700 px-2 py-0.5 text-[11px] font-bold text-white">
                  Sampul
                </span>
              )}
              <button
                type="button"
                onClick={() => hapusFoto(i)}
                disabled={mengunggah}
                aria-label={`Hapus foto ${i + 1}`}
                className="absolute right-1 top-1 flex min-h-7 min-w-7 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}
      <div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => void pilihGambar(e)}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => inputRef.current?.click()}
          disabled={mengunggah || penuh}
        >
          <ImagePlus className="h-4 w-4" aria-hidden />
          {mengunggah ? 'Mengunggah...' : penuh ? 'Sudah 10 foto' : 'Pilih dari Galeri HP'}
        </Button>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">
          Maksimal {MAKS_GAMBAR_PER_ITEM} foto (JPG/PNG, maks 5 MB tiap foto).
          Foto pertama jadi sampul. Ketuk foto untuk melihat besar.
        </p>
      </div>
      {mengunggah && progres && (
        <p className="mt-2 text-sm text-[var(--text-muted)]">{progres}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {pratinjau !== null && (
        <PratinjauFoto
          foto={nilai}
          indeksAwal={pratinjau}
          onTutup={() => setPratinjau(null)}
        />
      )}
    </div>
  )
}
