import { useCallback, useEffect, useState } from 'react'
import { ShieldAlert, UserPlus, Users, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { ALL_ROLES, can, ROLE_LABELS } from '../lib/roles'
import type { KasLog, Profile, Role } from '../lib/types'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  NotConfigured,
  PageHeader,
} from '../components/ui'

interface UserWithRoles {
  profile: Profile
  roles: Role[]
}

interface LogWithName extends KasLog {
  nama: string
}

type LoadStatus = 'loading' | 'ok' | 'empty' | 'error'

function formatWaktu(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

export default function AdminPage() {
  const { roles, notConfigured } = useAuth()
  const [users, setUsers] = useState<UserWithRoles[]>([])
  const [usersStatus, setUsersStatus] = useState<LoadStatus>('loading')
  const [logs, setLogs] = useState<LogWithName[]>([])
  const [logsStatus, setLogsStatus] = useState<LoadStatus>('loading')
  const [addRoleFor, setAddRoleFor] = useState<Record<string, Role>>({})
  const [actionError, setActionError] = useState('')
  const [busyUser, setBusyUser] = useState<string | null>(null)

  const isAdmin = can(roles, 'admin')

  const loadUsers = useCallback(async () => {
    setUsersStatus('loading')
    const [profilesRes, rolesRes] = await Promise.all([
      // Daftar kolom eksplisit (bukan '*'). Kolom email_google sudah
      // tidak ada lagi di profiles (pindah ke tabel allowlist, migrasi
      // 034) — daftar ini memang tidak memintanya.
      supabase.from('profiles').select('id, nama, jabatan, foto_url, no_hp, bio, instagram, tiktok, spotify_track, created_at').order('nama', { ascending: true }),
      supabase.from('user_roles').select('user_id, role'),
    ])
    if (profilesRes.error || rolesRes.error) {
      setUsersStatus('error')
      return
    }
    const profiles = (profilesRes.data ?? []) as Profile[]
    if (profiles.length === 0) {
      setUsersStatus('empty')
      setUsers([])
      return
    }
    const rolesByUser = new Map<string, Role[]>()
    for (const row of (rolesRes.data ?? []) as { user_id: string; role: Role }[]) {
      const list = rolesByUser.get(row.user_id) ?? []
      list.push(row.role)
      rolesByUser.set(row.user_id, list)
    }
    setUsers(
      profiles.map((profile) => ({
        profile,
        roles: rolesByUser.get(profile.id) ?? [],
      })),
    )
    setUsersStatus('ok')
  }, [])

  const loadLogs = useCallback(async () => {
    setLogsStatus('loading')
    const [logsRes, profilesRes] = await Promise.all([
      supabase
        .from('kas_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase.from('profiles').select('id, nama'),
    ])
    if (logsRes.error) {
      setLogsStatus('error')
      return
    }
    const rows = (logsRes.data ?? []) as KasLog[]
    if (rows.length === 0) {
      setLogsStatus('empty')
      setLogs([])
      return
    }
    const names = new Map<string, string>()
    for (const p of (profilesRes.data ?? []) as { id: string; nama: string }[]) {
      names.set(p.id, p.nama)
    }
    setLogs(
      rows.map((row) => ({
        ...row,
        nama: row.user_id ? (names.get(row.user_id) ?? 'Pengguna tidak dikenal') : 'Sistem',
      })),
    )
    setLogsStatus('ok')
  }, [])

  useEffect(() => {
    if (notConfigured || !isAdmin) return
    void loadUsers()
    void loadLogs()
  }, [notConfigured, isAdmin, loadUsers, loadLogs])

  if (notConfigured) return <NotConfigured />

  if (!isAdmin) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Tidak ada akses"
        description="Halaman ini hanya untuk admin kelas. Kalau kamu merasa ini keliru, hubungi admin kelas."
      />
    )
  }

  const addRole = async (userId: string, role: Role) => {
    setActionError('')
    setBusyUser(userId)
    const { error } = await supabase
      .from('user_roles')
      .insert({ user_id: userId, role })
    setBusyUser(null)
    if (error) {
      setActionError(`Gagal menambah role: ${error.message}`)
      return
    }
    await loadUsers()
  }

  const removeRole = async (userId: string, role: Role) => {
    setActionError('')
    setBusyUser(userId)
    const { error } = await supabase
      .from('user_roles')
      .delete()
      .eq('user_id', userId)
      .eq('role', role)
    setBusyUser(null)
    if (error) {
      setActionError(`Gagal menghapus role: ${error.message}`)
      return
    }
    await loadUsers()
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Admin"
        description="Kelola role pengguna dan pantau log aktivitas kas kelas."
      />

      {actionError && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 "
        >
          {actionError}
        </p>
      )}

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
          <Users className="h-5 w-5 text-[var(--teal)]" />
          Pengguna dan role
        </h2>
        {usersStatus === 'loading' && <LoadingSpinner label="Memuat pengguna..." />}
        {usersStatus === 'error' && (
          <EmptyState
            title="Gagal memuat pengguna"
            description="Coba muat ulang halaman. Kalau masih gagal, periksa koneksi internet kamu."
            action={<Button onClick={() => void loadUsers()}>Coba lagi</Button>}
          />
        )}
        {usersStatus === 'empty' && (
          <EmptyState
            title="Belum ada pengguna"
            description="Belum ada profil pengguna di database. Profil dibuat saat akun didaftarkan admin di dashboard Supabase."
          />
        )}
        {usersStatus === 'ok' && (
          <div className="flex flex-col gap-3">
            {users.map(({ profile, roles: userRoles }) => {
              const available = ALL_ROLES.filter((r) => !userRoles.includes(r))
              const selected = addRoleFor[profile.id] ?? available[0]
              return (
                <Card key={profile.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-base font-bold text-[var(--teal)] ">
                        {profile.nama.trim().charAt(0).toUpperCase() || '?'}
                      </div>
                      <div>
                        <p className="text-sm font-bold">{profile.nama}</p>
                        <p className="text-sm text-[var(--text-muted)]">
                          {profile.jabatan ?? 'Tanpa jabatan'}
                          {profile.no_hp ? ` - ${profile.no_hp}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {userRoles.length === 0 && (
                        <Badge tone="slate">Tanpa role</Badge>
                      )}
                      {userRoles.map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 "
                        >
                          {ROLE_LABELS[role]}
                          <button
                            type="button"
                            aria-label={`Hapus role ${ROLE_LABELS[role]} dari ${profile.nama}`}
                            onClick={() => void removeRole(profile.id, role)}
                            disabled={busyUser === profile.id}
                            className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-emerald-200 "
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                  {available.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                      <select
                        aria-label={`Role baru untuk ${profile.nama}`}
                        value={selected}
                        onChange={(e) =>
                          setAddRoleFor((prev) => ({
                            ...prev,
                            [profile.id]: e.target.value as Role,
                          }))
                        }
                        className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm focus:border-[var(--teal)] focus:outline-none"
                      >
                        {available.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="secondary"
                        disabled={busyUser === profile.id || !selected}
                        onClick={() => void addRole(profile.id, selected)}
                      >
                        <UserPlus className="h-4 w-4" />
                        Tambah role
                      </Button>
                    </div>
                  )}
                </Card>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">Log aktivitas kas</h2>
        {logsStatus === 'loading' && <LoadingSpinner label="Memuat log..." />}
        {logsStatus === 'error' && (
          <EmptyState
            title="Gagal memuat log"
            description="Coba muat ulang halaman. Kalau masih gagal, periksa koneksi internet kamu."
            action={<Button onClick={() => void loadLogs()}>Coba lagi</Button>}
          />
        )}
        {logsStatus === 'empty' && (
          <EmptyState
            title="Belum ada log aktivitas"
            description="Setiap perubahan kas yang dicatat akan muncul di sini."
          />
        )}
        {logsStatus === 'ok' && (
          <Card className="p-0">
            <ul className="divide-y divide-[var(--border)]">
              {logs.map((log) => (
                <li key={log.id} className="flex flex-wrap items-start justify-between gap-2 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold">{log.aksi}</p>
                    {log.detail && (
                      <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                        {log.detail}
                      </p>
                    )}
                    <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                      oleh {log.nama}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm text-[var(--text-muted)]">
                    {formatWaktu(log.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  )
}
