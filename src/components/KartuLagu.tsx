import { useEffect, useMemo, useState } from 'react'
import { Music2, Pause, Play, Trash2 } from 'lucide-react'
import type { LaguTersimpan } from '../lib/lagu'
import { labelLaguTersimpan } from '../lib/lagu'
import { fetchTrackMeta } from '../lib/spotify'
import type { TrackMeta } from '../lib/spotify'

function formatDurasi(detik: number): string {
  if (!Number.isFinite(detik) || detik <= 0) return '0:00'
  const m = Math.floor(detik / 60)
  const s = Math.floor(detik % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

/**
 * Meta oEmbed Spotify per trackId di daftar lagu (v10.57). Lagu iTunes
 * sudah membawa judul/artis/cover di data tersimpannya, jadi hanya
 * lagu Spotify yang diambil metanya. fetchTrackMeta sendiri punya
 * cache in-memory, jadi pemanggilan ulang tidak boros.
 */
export function useMetaSpotify(
  lagus: LaguTersimpan[],
): Record<string, TrackMeta | null> {
  const [peta, setPeta] = useState<Record<string, TrackMeta | null>>({})
  const ids = useMemo(
    () => lagus.filter((l) => l.kind === 'spotify').map((l) => l.trackId),
    [lagus],
  )
  useEffect(() => {
    if (ids.length === 0) return
    let hidup = true
    void Promise.all(
      ids.map((id) => fetchTrackMeta(id).then((meta) => [id, meta] as const)),
    ).then((pasangan) => {
      if (!hidup) return
      setPeta((lama) => ({ ...lama, ...Object.fromEntries(pasangan) }))
    })
    return () => {
      hidup = false
    }
  }, [ids])
  return peta
}

/**
 * Satu kartu lagu favorit (v10.57) — dipakai /profil dan halaman
 * detail anggota. Lagu iTunes: tombol putar pratinjau 30 detik +
 * progress. Lagu Spotify lama: tombol "Buka di Spotify". Lagu custom:
 * judul + artis, tanpa pratinjau.
 */
export default function KartuLagu({
  lagu,
  meta,
  sedangPutar,
  waktuPutar,
  durasiPutar,
  onTogglePutar,
  onHapus,
}: {
  lagu: LaguTersimpan
  meta: TrackMeta | null
  sedangPutar: boolean
  waktuPutar: number
  durasiPutar: number
  onTogglePutar: () => void
  /** Kalau diisi, tampil tombol hapus lagu ini. */
  onHapus?: () => void
}) {
  const judul =
    lagu.kind === 'itunes'
      ? lagu.lagu.trackName
      : lagu.kind === 'custom'
        ? lagu.trackName
        : (meta?.title ?? lagu.trackId)
  const artis =
    lagu.kind === 'itunes'
      ? lagu.lagu.artistName
      : lagu.kind === 'custom'
        ? lagu.artistName
        : (meta?.author ?? '')
  const artwork =
    lagu.kind === 'itunes'
      ? lagu.lagu.artwork
      : lagu.kind === 'spotify'
        ? meta?.thumbnail
        : null
  const previewUrl = lagu.kind === 'itunes' ? lagu.lagu.previewUrl : null

  return (
    <div className="rounded-2xl border border-white/70 bg-white/60 p-4 shadow-sm">
      <div className="flex items-center gap-3">
        {artwork ? (
          <img
            src={artwork}
            alt=""
            className="h-16 w-16 shrink-0 rounded-full object-cover shadow"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#10262b] text-white shadow"
          >
            <Music2 className="h-7 w-7" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-[var(--text)]">
            {judul}
          </p>
          <p className="truncate text-sm text-[var(--text-muted)]">
            {artis || '—'}
          </p>
          {lagu.kind === 'custom' && (
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Lagu custom — tidak ada pratinjau audio.
            </p>
          )}
        </div>
        {previewUrl ? (
          <button
            type="button"
            onClick={onTogglePutar}
            aria-label={
              sedangPutar
                ? `Jeda pratinjau lagu ${judul}`
                : `Putar pratinjau lagu ${judul}`
            }
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-[var(--teal-solid)] text-white shadow-md transition hover:opacity-90"
          >
            {sedangPutar ? (
              <Pause className="h-6 w-6" aria-hidden />
            ) : (
              <Play className="ml-0.5 h-6 w-6" aria-hidden />
            )}
          </button>
        ) : lagu.kind === 'spotify' ? (
          <a
            href={`https://open.spotify.com/track/${lagu.trackId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[var(--teal-solid)] px-4 py-2 text-sm font-bold text-white shadow-md"
          >
            Buka di Spotify
          </a>
        ) : null}
        {onHapus ? (
          <button
            type="button"
            onClick={onHapus}
            aria-label={`Hapus lagu ${labelLaguTersimpan(lagu)}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/70 text-red-600 shadow-sm transition hover:bg-white"
          >
            <Trash2 className="h-5 w-5" aria-hidden />
          </button>
        ) : null}
      </div>
      {previewUrl && sedangPutar && (
        <div className="mt-3">
          <div
            className="h-1.5 overflow-hidden rounded-full bg-white/70"
            role="progressbar"
            aria-valuenow={
              durasiPutar > 0
                ? Math.min(100, Math.round((waktuPutar / durasiPutar) * 100))
                : 0
            }
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progress pratinjau lagu"
          >
            <div
              className="h-full rounded-full bg-[var(--teal-solid)] transition-all"
              style={{
                width: `${
                  durasiPutar > 0
                    ? Math.min(100, (waktuPutar / durasiPutar) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
            {formatDurasi(waktuPutar)} / {formatDurasi(durasiPutar)}
          </p>
        </div>
      )}
    </div>
  )
}
