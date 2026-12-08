# Backup Database SKB 25

## Cara backup (manual)

```bash
cd ~/workspace/skb25-website
node scripts/backup-db.mjs
```

Hasilnya di `backups/<YYYYMMDD>/`: satu file JSON per tabel + `manifest.json`
(jumlah baris per tabel). Yang dicadangkan: **semua tabel skema `public`
kecuali tabel snapshot `*_backup_*`**.

**Yang TIDAK ikut backup:**
- **Schema (DDL)** — didefinisikan oleh `supabase/migrations/` di repo ini
  (repo `skb25-source`). Untuk membangun ulang schema, jalankan migrasi
  001–039 di database kosong.
- **Akun Auth (login Google siswa)** — tinggal di Supabase Auth, bukan di
  tabel public. Yang ikut hanya ikatannya (`member_logins`) dan allowlist
  email (`member_email_allowlist`). Siswa yang akun Auth-nya hilang bisa
  klaim ulang namanya lewat `/pilih-nama`.
- **File Storage** (foto galeri, foto anggota, lampiran) — TIDAK ikut.
  File-file itu ada di bucket Supabase; unduh manual bila perlu.

## Cara restore

```bash
cd ~/workspace/skb25-website
node scripts/backup-db.mjs --restore backups/<YYYYMMDD>
```

- Restore **idempotent**: `INSERT ... ON CONFLICT DO NOTHING` — baris yang
  sudah ada dilewati, jadi aman dijalankan dua kali.
- Urutan tabel sudah diatur supaya FK terpenuhi (profiles dulu, baru
  tabel anak seperti `member_logins`, `kas_iuran`, `polling_suara`).
- `created_by` yang menunjuk akun Auth yang sudah tidak ada di-NULL-kan
  otomatis (FK `created_by -> auth.users` tidak mengizinkan UUID asing).
- Restore **tidak menghapus** data yang sudah ada — hanya menambah yang
  hilang. Untuk mengembalikan database ke kondisi backup secara penuh
  (termasuk menghapus baris baru), kosongkan dulu tabel-tabelnya secara
  manual lewat SQL, lalu jalankan restore.

## Jadwal

Tidak ada backup otomatis (cron) saat ini — backup dijalankan manual
dengan perintah di atas. Disarankan: **seminggu sekali**, dan selalu
sebelum perubahan besar (migrasi, reset kas, hapus massal).

Selain file JSON ini, ada juga snapshot di dalam database sendiri:
tabel `*_backup_YYYYMMDD` (mis. `tugas_backup_20261122`) — salinan
cepat tabel penting di tanggal tersebut.

## Keamanan

Folder `backups/` berisi data sensitif (nomor HP, email Google terdaftar,
kunci push) dan **sudah masuk `.gitignore`** — tidak akan ikut ter-commit
ke repo `skb25-source`. Jangan pernah menyalin folder ini ke tempat
publik, jangan kirim lewat chat, jangan unggah ke file hosting.
