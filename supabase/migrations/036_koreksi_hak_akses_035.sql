-- 036_koreksi_hak_akses_035.sql
-- v10.31 — Koreksi dua REVOKE di migrasi 035 yang ternyata TIDAK
-- efektif karena Supabase memberi hak tingkat TABEL secara eksplisit
-- per peran (relacl member_logins = arwdDxtm untuk anon/authenticated/
-- service_role; proacl klaim_nama = X eksplisit untuk tiap peran).
--
-- (a) S9: REVOKE UPDATE (kolom) saja tidak memblokir apa pun selama
--     hak UPDATE tingkat tabel masih ada — hak tabel berlaku untuk
--     semua kolom. Perbaikan: cabut UPDATE tingkat tabel dari
--     authenticated, lalu GRANT kembali HANYA untuk terakhir_aktif.
--     Setelah ini, UPDATE member_id/user_id/email lewat REST ditolak
--     untuk semua akun login (termasuk admin); heartbeat (hanya
--     terakhir_aktif) tetap jalan. Perbaikan ikatan admin tetap bisa
--     lewat DB owner (run-sql).
-- (b) S12: REVOKE EXECUTE FROM PUBLIC tidak memblokir anon karena
--     EXECUTE diberikan eksplisit per peran, bukan lewat PUBLIC.
--     Perbaikan: REVOKE EXECUTE FROM anon secara eksplisit.
--     authenticated + service_role tetap bisa memanggil klaim_nama.
-- Diverifikasi dengan has_column_privilege / has_function_privilege
-- setelah migrasi jalan.

-- S9 (koreksi): UPDATE member_logins hanya kolom terakhir_aktif.
revoke update on public.member_logins from authenticated;
grant update (terakhir_aktif) on public.member_logins to authenticated;

-- S12 (koreksi): anon tidak boleh memanggil klaim_nama.
revoke execute on function public.klaim_nama(uuid) from anon;
