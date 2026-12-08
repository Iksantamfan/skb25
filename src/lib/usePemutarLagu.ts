import { useCallback, useEffect, useRef, useState } from 'react'
import type { SyntheticEvent } from 'react'

/**
 * Pemutar pratinjau lagu bersama (v10.57): satu elemen <audio> untuk
 * satu daftar lagu — yang diputar ditandai putarIndex. Pemanggil
 * me-render <audio> sendiri dengan ref + src dari hook ini.
 */
export function usePemutarLagu() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [putarIndex, setPutarIndex] = useState<number | null>(null)
  const [sedangPutar, setSedangPutar] = useState(false)
  const [waktuPutar, setWaktuPutar] = useState(0)
  const [durasiPutar, setDurasiPutar] = useState(0)

  const togglePutar = useCallback(
    (index: number) => {
      const audio = audioRef.current
      if (putarIndex === index) {
        if (sedangPutar) {
          audio?.pause()
          setSedangPutar(false)
        } else if (audio) {
          void audio
            .play()
            .then(
              () => setSedangPutar(true),
              () => setSedangPutar(false),
            )
        }
        return
      }
      setPutarIndex(index)
    },
    [putarIndex, sedangPutar],
  )

  // Mainkan saat putarIndex berubah (src audio ikut berubah lewat render).
  useEffect(() => {
    if (putarIndex === null) return
    const audio = audioRef.current
    if (!audio) return
    setWaktuPutar(0)
    setDurasiPutar(0)
    void audio
      .play()
      .then(
        () => setSedangPutar(true),
        () => setSedangPutar(false),
      )
  }, [putarIndex])

  const hentikan = useCallback(() => {
    try {
      audioRef.current?.pause()
    } catch {
      // Abaikan.
    }
    setSedangPutar(false)
    setPutarIndex(null)
    setWaktuPutar(0)
    setDurasiPutar(0)
  }, [])

  // Hentikan audio saat halaman ditinggal.
  useEffect(
    () => () => {
      try {
        audioRef.current?.pause()
      } catch {
        // Abaikan.
      }
    },
    [],
  )

  return {
    audioRef,
    putarIndex,
    sedangPutar,
    waktuPutar,
    durasiPutar,
    togglePutar,
    hentikan,
    onTimeUpdate: (e: SyntheticEvent<HTMLAudioElement>) =>
      setWaktuPutar(e.currentTarget.currentTime),
    onLoadedMetadata: (e: SyntheticEvent<HTMLAudioElement>) =>
      setDurasiPutar(e.currentTarget.duration),
    onEnded: () => setSedangPutar(false),
  }
}
