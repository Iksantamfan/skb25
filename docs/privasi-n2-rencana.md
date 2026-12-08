# N2 — Rencana penguncian privasi (MENUNGGU KEPUTUSAN IKSAN)

Status: **belum diputuskan, belum diterapkan.** Dokumen ini menyiapkan
mekanismenya supaya keputusan Iksan bisa diterapkan dalam satu langkah
kecil nanti. Jangan jalankan SQL di bawah ini sebelum Iksan memilih.

## Yang masih terbaca anon saat ini (by design, sejak awal)

| Data | Tabel/kolom | Siapa yang bisa baca |
|---|---|---|
| Nomor HP anggota | `profiles.no_hp` | anon (semua pengunjung) |
| Instagram / TikTok | `profiles.instagram`, `profiles.tiktok` | anon |
| Status kas per anak | `kas_iuran` (anggota_id, bulan, jumlah, status) | anon |
| Peran anggota | `profiles.role` | anon |

Perbandingan: email Google (`member_email_allowlist`) sudah admin-only
sejak v10.29 (T3). Yang di atas belum pernah dikunci karena Iksan belum
memutuskan — ada trade-off: orang tua/wali kelas mungkin butuh melihat
status iuran; nomor HP mungkin memang sengaja publik untuk koordinasi
kelas.

## Opsi keputusan (pilih satu)

- **A — Kunci semuanya (login-only):** no_hp, instagram, tiktok, dan
  status kas per anak hanya terlihat setelah login (siswa login melihat
  data diri sendiri + ringkasan kas kelas, bukan per anak).
- **B — Kunci sebagian:** mis. no_hp login-only, tapi kas per anak tetap
  publik (transparansi iuran), atau sebaliknya.
- **C — Biarkan publik:** tetap seperti sekarang.

## SQL siap pakai (jalankan salah satu, sesuai pilihan)

Jalankan lewat `run-sql` (DB owner). Semua perintah idempotent.

### Opsi A — kunci semuanya

```sql
-- 1. Cabut SELECT anon dari profiles (buat view publik tanpa kolom sensitif)
--    Catatan: profiles.select anon saat ini USING (true) — ganti dengan
--    policy yang tetap mengizinkan baca kolom publik via view terpisah.
--    Langkah yang disarankan: buat view profiles_publik (id, nama,
--    jabatan, foto_url, bio, role) untuk anon, dan profiles tetap
--    dibaca penuh hanya oleh login.
create or replace view public.profiles_publik as
  select id, nama, jabatan, foto_url, bio, role, nama_panggilan, created_at
  from public.profiles;

-- 2. Kunci kas_iuran untuk anon: hanya login yang boleh SELECT.
drop policy if exists "kas_iuran select anon" on public.kas_iuran;
-- (ganti dengan policy SELECT untuk authenticated saja)
create policy "kas_iuran select login" on public.kas_iuran
for select to authenticated using (true);

-- 3. Klien: halaman Kas publik harus memakai profiles_publik untuk
--    nama/foto, dan halaman anggota menyembunyikan no_hp/sosmed bila
--    pengunjung belum login (cek user di AuthContext).
```

### Opsi B — kunci no_hp + sosmed saja (kas tetap publik)

```sql
-- Sama seperti langkah 1 di atas (view profiles_publik), tapi
-- kas_iuran tetap seperti sekarang (policy "kas_iuran select anon"
-- dipertahankan).
```

### Opsi C — biarkan publik

Tidak ada perubahan. Dokumen ini disimpan sebagai catatan keputusan.

## Yang sudah disiapkan (v10.31)

- Mekanisme view + policy di atas sudah dirancang dan ditulis di sini;
  tinggal jalankan + sesuaikan klien (estimasi: 1 sesi builder).
- `dump-seed.py` (S15) sudah memastikan seed tes tidak pernah berisi
  no_hp asli — jadi keputusan N2 tidak akan bocor lewat seed.
- `llms.txt` / `llms-full.txt` (v10.30) sudah tidak memuat no_hp,
  email, atau status kas per anak.
