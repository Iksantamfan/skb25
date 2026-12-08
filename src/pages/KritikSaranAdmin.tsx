import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCheck, Eye, EyeOff, MessageSquareText, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { can, useRoles } from '../lib/roles'
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, PageHeader } from '../components/ui'
import type { KritikSaran, KritikSaranKategori } from '../lib/types'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const KATEGORI_LABEL: Record<KritikSaranKategori, string> = {
  kritik: 'Kritik',
  saran: 'Saran',
  lainnya: 'Lainnya',
}

const KATEGORI_TONE: Record<KritikSaranKategori, 'red' | 'green' | 'slate'> = {
  kritik: 'red',
  saran: 'green',
  lainnya: 'slate',
}

type Filter = 'semua' | 'belum' | 'sudah'

export default function KritikSaranAdminPage() {
  const roles = useRoles()
  const bolehKelola = can(roles, 'kritik_saran')

  const [rows, setRows] = useState<KritikSaran[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (!memuat && !gagal) sudahMuat.current = true
  }, [memuat, gagal])
  const [pesan, setPesan] = useState<string | null>(null)
  const [memproses, setMemproses] = useState(false)
  const [filter, setFilter] = useState<Filter>('semua')
  const [hapusTarget, setHapusTarget] = useState<KritikSaran | null>(null)

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setMemuat(true)
    setGagal(null)
    const { data, error } = await supabase
      .from('kritik_saran')
      .select('id, nama, kategori, pesan, dibaca, created_at')
      .order('created_at', { ascending: false })
    if (error) {
      setGagal(`Kritik & saran gagal dimuat: ${pesanError(error)}`)
      setRows([])
    } else {
      setRows((data ?? []) as KritikSaran[])
    }
    setMemuat(false)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const belumDibaca = useMemo(() => rows.filter((r) => !r.dibaca).length, [rows])
  const tampil = useMemo(
    () =>
      rows.filter((r) =>
        filter === 'semua' ? true : filter === 'belum' ? !r.dibaca : r.dibaca,
      ),
    [rows, filter],
  )

  const tandai = async (item: KritikSaran, dibaca: boolean) => {
    setMemproses(true)
    setPesan(null)
    const { error } = await supabase
      .from('kritik_saran')
      .update({ dibaca })
      .eq('id', item.id)
    if (error) {
      setPesan(`Gagal mengubah status: ${pesanError(error)}`)
    } else {
      setPesan(
        dibaca
          ? 'Ditandai sudah dibaca.'
          : 'Ditandai belum dibaca.',
      )
      await muat()
      window.dispatchEvent(new Event('kritik-saran-berubah'))
    }
    setMemproses(false)
  }

  const hapus = async () => {
    if (!hapusTarget) return
    setMemproses(true)
    const { error } = await supabase
      .from('kritik_saran')
      .delete()
      .eq('id', hapusTarget.id)
    if (error) {
      setPesan(`Gagal menghapus: ${pesanError(error)}`)
    } else {
      setPesan('Kritik/saran dihapus permanen.')
      setHapusTarget(null)
      await muat()
      window.dispatchEvent(new Event('kritik-saran-berubah'))
    }
    setMemproses(false)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kritik & Saran"
        description="Kotak masuk kritik dan saran dari anak kelas. Hanya admin yang bisa melihatnya — pengunjung hanya bisa mengirim, tidak bisa membaca."
      />

      {belumDibaca > 0 && (
        <p className="rounded-xl bg-amber-100/80 px-4 py-3 text-sm font-semibold text-amber-800">
          Ada {belumDibaca} kritik/saran yang belum dibaca.
        </p>
      )}

      {pesan && (
        <p role="alert" className="rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-800">
          {pesan}
        </p>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter kritik dan saran">
        {(
          [
            ['semua', `Semua (${rows.length})`],
            ['belum', `Belum dibaca (${belumDibaca})`],
            ['sudah', `Sudah dibaca (${rows.length - belumDibaca})`],
          ] as [Filter, string][]
        ).map(([nilai, label]) => (
          <button
            key={nilai}
            type="button"
            onClick={() => setFilter(nilai)}
            aria-pressed={filter === nilai}
            className={`min-h-[44px] rounded-full px-4 text-sm font-semibold transition-all ${
              filter === nilai
                ? 'bg-gradient-to-r from-[#0d9488] to-sky-600 text-white shadow-md shadow-teal-900/20'
                : 'border border-white/70 bg-white/60 text-[var(--text-muted)] hover:bg-white/85 hover:text-[var(--text)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {memuat && <LoadingSpinner label="Memuat kritik & saran..." />}

      {!memuat && gagal && (
        <Card className="p-5">
          <p className="font-semibold text-red-600">Kritik & saran gagal dimuat</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{gagal}</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => void muat()}>
              Coba lagi
            </Button>
          </div>
        </Card>
      )}

      {!memuat && !gagal && tampil.length === 0 && (
        <EmptyState
          icon={<MessageSquareText className="h-8 w-8" aria-hidden />}
          title={rows.length === 0 ? 'Belum ada kritik/saran' : 'Tidak ada yang cocok dengan filter ini'}
          description={
            rows.length === 0
              ? 'Begitu ada anak kelas yang mengirim kritik atau saran, pesannya akan tampil di sini.'
              : 'Coba ubah filter di atas.'
          }
        />
      )}

      {!memuat && !gagal && tampil.length > 0 && (
        <ul className="space-y-3">
          {tampil.map((item) => (
            <li key={item.id}>
              <Card className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[var(--text)]">
                        {item.nama?.trim() ? item.nama : 'Anonim'}
                      </h3>
                      <Badge tone={KATEGORI_TONE[item.kategori]}>
                        {KATEGORI_LABEL[item.kategori]}
                      </Badge>
                      {!item.dibaca && <Badge tone="amber">Baru</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-[var(--text-muted)]">
                      {formatTanggal(item.created_at)}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                      {item.pesan}
                    </p>
                  </div>
                  {bolehKelola && (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Button
                        variant="secondary"
                        onClick={() => void tandai(item, !item.dibaca)}
                        disabled={memproses}
                      >
                        {item.dibaca ? (
                          <>
                            <EyeOff className="h-4 w-4" aria-hidden />
                            Belum dibaca
                          </>
                        ) : (
                          <>
                            <Eye className="h-4 w-4" aria-hidden />
                            Sudah dibaca
                          </>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setHapusTarget(item)}
                        aria-label={`Hapus kritik/saran dari ${item.nama?.trim() ? item.nama : 'Anonim'}`}
                      >
                        <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                      </Button>
                    </span>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={hapusTarget !== null}
        onClose={() => setHapusTarget(null)}
        title="Hapus permanen?"
      >
        <p className="text-sm text-[var(--text-muted)]">
          Pesan dari{' '}
          <strong>{hapusTarget?.nama?.trim() ? hapusTarget.nama : 'Anonim'}</strong>{' '}
          akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" onClick={() => void hapus()} disabled={memproses}>
            {memproses ? 'Menghapus...' : 'Hapus permanen'}
          </Button>
        </div>
      </Modal>

      <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
        <CheckCheck className="h-4 w-4" aria-hidden />
        Tandai sudah dibaca setelah ditindaklanjuti, supaya yang baru mudah ketahuan.
      </p>
    </div>
  )
}
