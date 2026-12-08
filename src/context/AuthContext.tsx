import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { useLocation } from 'react-router-dom'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { ambilMemberLogin } from '../lib/memberLogin'
import type { MemberLogin, PeranAkun, Profile } from '../lib/types'

interface AuthContextValue {
  user: User | null
  session: Session | null
  profile: Profile | null
  roles: string[]
  /** v10.40: true kalau punya baris user_roles 'guru' (Pak Fariz). */
  isGuru: boolean
  /** Peran akun pengelola (v10.25): profiles.role anggota yang terikat
      ke akun ini ('siswa'/'ketua'/'wakil_ketua'/'sekretaris'/'bendahara'/
      'tim_media' — v10.55), null kalau belum terikat atau admin email
      (Iksan, tanpa ikatan). */
  accountRole: PeranAkun | null
  loading: boolean
  notConfigured: boolean
  signOut: () => Promise<void>
  /** Ikatan akun login ini ke anggota (member_logins), null kalau belum terikat. */
  memberLogin: MemberLogin | null
  /** True setelah status ikatan selesai dicek pertama kali. */
  memberLoginChecked: boolean
  /** Nama anggota yang terikat ke akun ini (dari profiles), null kalau belum terikat. */
  linkedMemberName: string | null
  /** Muat ulang status ikatan (dipakai habis "Pilih namamu" berhasil). */
  refreshMemberLogin: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** Pelacak terakhir aktif (v10.24): kunci localStorage per user. */
const AKTIF_KEY = 'skb25-aktif-terakhir'
/** Jeda minimum antar pembaruan terakhir_aktif per user. */
const AKTIF_JEDA_MS = 5 * 60 * 1000

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  // Peran EFEKTIF (v10.25): ['admin'] kalau punya baris user_roles admin
  // (Iksan), kalau tidak peran akun dari profiles.role anggota terikat.
  const [isAdmin, setIsAdmin] = useState(false)
  // v10.40: Guru dikenali dari baris user_roles 'guru' (bukan profiles —
  // profiles diasumsikan = 23 siswa). Guru bukan admin penuh.
  const [isGuru, setIsGuru] = useState(false)
  const [accountRole, setAccountRole] = useState<PeranAkun | null>(null)
  const roles = useMemo<string[]>(
    () =>
      isAdmin
        ? ['admin']
        : isGuru
          ? ['guru']
          : accountRole && accountRole !== 'siswa'
            ? [accountRole]
            : [],
    [isAdmin, isGuru, accountRole],
  )
  const [loading, setLoading] = useState(true)
  const [memberLogin, setMemberLogin] = useState<MemberLogin | null>(null)
  const [memberLoginChecked, setMemberLoginChecked] = useState(false)
  const [linkedMemberName, setLinkedMemberName] = useState<string | null>(null)
  const sessionRef = useRef<Session | null>(null)
  sessionRef.current = session

  const refreshMemberLogin = useCallback(async (uidParam?: string) => {
    // uidParam: pemanggil yang baru menerima sesi (init/onAuthStateChange)
    // meneruskan uid segar — sessionRef.current masih berisi sesi lama
    // (null) sampai render berikutnya, jadi membacanya di sini saja akan
    // membuat pengecekan ikatan tidak pernah jalan (regresi v10.29).
    const uid = uidParam ?? sessionRef.current?.user?.id
    if (!uid) {
      setMemberLogin(null)
      setLinkedMemberName(null)
      setAccountRole(null)
      setMemberLoginChecked(true)
      return
    }
    const row = await ambilMemberLogin(uid)
    setMemberLogin(row)
    if (row) {
      const { data } = await supabase
        .from('profiles')
        .select('nama, role')
        .eq('id', row.member_id)
        .maybeSingle()
      setLinkedMemberName(
        (data as { nama: string } | null)?.nama ?? null,
      )
      // Peran akun pengelola (v10.25): dibaca dari anggota yang terikat.
      const peran = (data as { role?: string } | null)?.role ?? null
      setAccountRole(
        peran === 'ketua' || peran === 'wakil_ketua' || peran === 'sekretaris' || peran === 'bendahara' || peran === 'tim_media' || peran === 'siswa'
          ? peran
          : null,
      )
    } else {
      setLinkedMemberName(null)
      setAccountRole(null)
    }
    setMemberLoginChecked(true)
  }, [])

  // Muat ulang profil + peran akun dari server (v10.29, T7): peran bisa
  // berubah sewaktu-waktu karena admin mengubahnya dari dashboard —
  // tanpa ini, user yang sedang login memegang hak lama sampai reload /
  // refresh token (±1 jam). Dipakai saat login, saat aplikasi kembali
  // fokus, dan saat masuk /dashboard.
  const terakhirMuatPeran = useRef(0)
  const muatUlangAkun = useCallback(
    async (paksa = false, uidParam?: string) => {
      // uidParam: lihat komentar di refreshMemberLogin — pemanggil yang
      // baru menerima sesi harus meneruskan uid-nya, karena sessionRef
      // baru diperbarui pada render berikutnya.
      const uid = uidParam ?? sessionRef.current?.user?.id
      if (!uid) return
      const sekarang = Date.now()
      if (!paksa && sekarang - terakhirMuatPeran.current < 60 * 1000) return
      terakhirMuatPeran.current = sekarang
      const [profileRes, rolesRes] = await Promise.all([
        // Daftar kolom eksplisit (bukan '*'): kolom email_google sudah
        // tidak ada lagi di profiles (pindah ke tabel allowlist, migrasi
        // 034) — daftar ini memang tidak memintanya.
        supabase
          .from('profiles')
          .select('id, nama, jabatan, foto_url, no_hp, bio, instagram, tiktok, spotify_track, created_at')
          .eq('id', uid)
          .maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', uid),
      ])
      if (!profileRes.error && profileRes.data) {
        setProfile(profileRes.data as Profile)
      } else {
        setProfile(null)
      }
      // Admin utama (Iksan) dikenali dari baris user_roles 'admin' —
      // satu-satunya baris yang tersisa di tabel itu (migrasi 030
      // menghapus baris yatim seed akun lama). Peran pengelola
      // (ketua/wakil_ketua/sekretaris/bendahara/tim_media) dibaca dari
      // profiles.role lewat refreshMemberLogin di bawah, bukan dari
      // user_roles.
      if (!rolesRes.error && rolesRes.data) {
        const daftar = rolesRes.data as { role: string }[]
        setIsAdmin(daftar.some((row) => row.role === 'admin'))
        setIsGuru(daftar.some((row) => row.role === 'guru'))
      } else {
        setIsAdmin(false)
        setIsGuru(false)
      }
      // Ikatan ke anggota (Login Google): dicek di sini supaya loading
      // selesai hanya setelah status ikatan diketahui — prompt
      // "Pilih namamu" tidak berkedip untuk user yang sudah terikat.
      await refreshMemberLogin(uid)
    },
    [refreshMemberLogin],
  )

  const notConfigured = !isSupabaseConfigured

  useEffect(() => {
    if (notConfigured) {
      setLoading(false)
      return
    }

    let alive = true

    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return
      setSession(data.session)
      if (data.session?.user) {
        // Muat akun sekali saat login (paksa, tanpa throttle 60 detik).
        // Teruskan uid dari sesi ini — sessionRef belum diperbarui.
        void muatUlangAkun(true, data.session.user.id).finally(() => {
          if (alive) setLoading(false)
        })
      } else {
        setMemberLoginChecked(true)
        setLoading(false)
      }
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!alive) return
        setSession(nextSession)
        if (nextSession?.user) {
          void muatUlangAkun(true, nextSession.user.id)
        } else {
          setProfile(null)
          setIsAdmin(false)
          setIsGuru(false)
          setAccountRole(null)
          setMemberLogin(null)
          setLinkedMemberName(null)
          setMemberLoginChecked(true)
        }
      },
    )

    return () => {
      alive = false
      listener.subscription.unsubscribe()
    }
  }, [notConfigured, muatUlangAkun])

  // Peran berubah saat aplikasi kembali fokus (v10.29, T7): muat ulang
  // peran (throttle 60 detik, supaya bolak-balik tab tidak membanjiri
  // server dengan request).
  const lokasi = useLocation()
  const pathnameSebelumnya = useRef(lokasi.pathname)
  useEffect(() => {
    const segarkan = () => {
      if (document.visibilityState === 'hidden') return
      if (!sessionRef.current?.user) return
      void muatUlangAkun(false)
    }
    window.addEventListener('focus', segarkan)
    document.addEventListener('visibilitychange', segarkan)
    return () => {
      window.removeEventListener('focus', segarkan)
      document.removeEventListener('visibilitychange', segarkan)
    }
  }, [muatUlangAkun])

  // Peran berubah saat masuk /dashboard (v10.29, T7): muat ulang tanpa
  // throttle saat pertama kali masuk dari luar dashboard, supaya user
  // yang baru dipromosikan langsung bisa masuk tanpa reload halaman.
  useEffect(() => {
    const sebelumnya = pathnameSebelumnya.current
    pathnameSebelumnya.current = lokasi.pathname
    const masukDashboard =
      lokasi.pathname.startsWith('/dashboard') &&
      !sebelumnya.startsWith('/dashboard')
    if (masukDashboard && sessionRef.current?.user) {
      void muatUlangAkun(true)
    }
  }, [lokasi.pathname, muatUlangAkun])

  // Lacak terakhir aktif (v10.24, daftar "Sedang login" admin): user
  // terikat yang memuat aplikasi — paling cepat 1x per 5 menit per user
  // (kunci localStorage per user_id), sekali saat load + interval.
  useEffect(() => {
    if (!memberLogin) return
    const userId = memberLogin.user_id
    const kunci = `${AKTIF_KEY}:${userId}`
    const tandai = async () => {
      try {
        const terakhir = Number(localStorage.getItem(kunci) || '0')
        if (Date.now() - terakhir < AKTIF_JEDA_MS) return
        localStorage.setItem(kunci, String(Date.now()))
      } catch {
        // Tetap coba update walau penyimpanan tidak tersedia.
      }
      await supabase
        .from('member_logins')
        .update({ terakhir_aktif: new Date().toISOString() })
        .eq('user_id', userId)
    }
    void tandai()
    const timer = window.setInterval(() => {
      void tandai()
    }, AKTIF_JEDA_MS)
    return () => window.clearInterval(timer)
  }, [memberLogin])

  const signOut = async () => {
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
    setIsAdmin(false)
    setIsGuru(false)
    setAccountRole(null)
    setMemberLogin(null)
    setLinkedMemberName(null)
    setMemberLoginChecked(true)
  }

  const value: AuthContextValue = {
    user: session?.user ?? null,
    session,
    profile,
    roles,
    isGuru,
    accountRole,
    loading,
    notConfigured,
    signOut,
    memberLogin,
    memberLoginChecked,
    linkedMemberName,
    refreshMemberLogin,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider')
  return ctx
}
