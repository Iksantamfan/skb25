import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

// createClient menolak URL kosong, jadi saat env belum diisi dipakai URL
// placeholder yang valid secara sintaks. Tidak ada query yang dikirim
// sebelum isSupabaseConfigured true; halaman menampilkan layar
// "Belum terhubung ke Supabase" dalam kondisi itu.
export const supabase = createClient(
  supabaseUrl || 'https://belum-dikonfigurasi.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      // Login Google memakai PKCE (bukan implicit): callback OAuth kembali
      // dengan ?code= yang ditukar jadi sesi saat halaman dimuat.
      // Tanpa ini, default auth-js adalah implicit dan callback ?code=
      // tidak pernah ditukar jadi sesi.
      flowType: 'pkce',
    },
  },
)
