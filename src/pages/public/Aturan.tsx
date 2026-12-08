import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Aturan } from '../../lib/types'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { EmptyState, LoadingSpinner } from '../../components/ui'
import SectionShell from './SectionShell'
import { SectionHeading } from '../../components/sections/shared'

type Status = 'loading' | 'ok' | 'error'

/** Halaman publik "Aturan kelas": kartu buka-tutup per aturan. */
export default function AturanPage() {
  const { teks } = useSiteSettings()
  const [items, setItems] = useState<Aturan[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const [terbuka, setTerbuka] = useState<string | null>(null)

  useEffect(() => {
    let aktif = true
    async function muat() {
      setStatus('loading')
      const { data, error } = await supabase
        .from('aturan')
        .select('*')
        .order('urutan', { ascending: true })
        .order('created_at', { ascending: true })
      if (!aktif) return
      if (error) {
        setStatus('error')
        setErrorMsg(error.message)
        return
      }
      setItems((data ?? []) as Aturan[])
      setStatus('ok')
    }
    void muat()
    return () => {
      aktif = false
    }
  }, [])

  return (
    <SectionShell>
      <SectionHeading
        eyebrow={teks('aturan_eyebrow', 'Aturan Sekolah')}
        title={teks('aturan_title', 'Aturan Sekolah')}
        description={teks(
          'aturan_desc',
          'Aturan yang disepakati bersama, dibaca dulu sebelum protes.',
        )}
      />

      {status === 'loading' && <LoadingSpinner label="Memuat aturan..." />}
      {status === 'error' && (
        <EmptyState
          title="Gagal memuat aturan"
          description={errorMsg || 'Coba muat ulang halaman.'}
        />
      )}
      {status === 'ok' && items.length === 0 && (
        <EmptyState
          title="Belum ada aturan"
          description="Admin kelas belum menulis aturan kelas."
        />
      )}
      {status === 'ok' && items.length > 0 && (
        <div className="space-y-3">
          {items.map((a) => {
            const buka = terbuka === a.id
            return (
              <div
                key={a.id}
                className="overflow-hidden rounded-3xl border border-white/60 bg-white/60 shadow-sm backdrop-blur"
              >
                <button
                  type="button"
                  onClick={() => setTerbuka(buka ? null : a.id)}
                  aria-expanded={buka}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 p-4 text-left"
                >
                  <span className="text-base font-bold">{a.judul}</span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 transition-transform ${
                      buka ? 'rotate-180' : ''
                    }`}
                    aria-hidden
                  />
                </button>
                {buka ? (
                  <p className="whitespace-pre-wrap border-t border-white/60 px-4 py-3 text-sm leading-relaxed">
                    {a.isi}
                  </p>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </SectionShell>
  )
}
