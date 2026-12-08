-- 020_revert_akun_siswa.sql — Rollback v10.2 ke v10.1 (mode per-perangkat).
--
-- Konteks: Iksan membatalkan akun siswa (21:09 WIB, "buat kaya awal aja dah,
-- ini ga jadi" + "akun nya hapus sisain akun gua"). 22 akun Auth dihapus,
-- profiles.id dikembalikan ke UUID seed lama (mapping dari
-- kas_iuran_backup_pre_reset_20261119 join kas_iuran), akun admin Iksan
-- (kpret595@gmail.com) tidak disentuh. Data kas TIDAK di-revert (reset
-- 0/23 lunas tetap), fitur kas nominal (016) + perbaikan pencarian dan
-- temuan audit v10.1 tetap. Pencabutan peran admin Indy juga tetap
-- (keputusan eksplisit Iksan 21:05 WIB).
--
-- Mengembalikan skema persis seperti migrasi 012/013/017:
-- pengumuman_baca(pengumuman_id, device_id),
-- polling_suara(polling_id, device_id, opsi_id),
-- policy insert/select/delete anon+login device-mode,
-- fungsi ubah_suara_polling(uuid, text, uuid[]) dan cek_suara_tunggal()
-- berbasis device_id, RLS tugas_selesai select seperti 001,
-- policy tugas_selesai_perangkat seperti 012.
-- Data di ketiga tabel saat migrasi ini jalan = 0 baris, jadi penghapusan
-- kolom user_id tidak menghilangkan data. Fungsi hasil_polling() (buatan
-- 018, tidak dipakai v10.1) dihapus.
--
-- Idempotent: semua DROP pakai IF EXISTS; ADD COLUMN pakai IF NOT EXISTS;
-- pembuatan constraint/policy lewat DROP IF EXISTS + CREATE (atau DO block
-- bersyarat); CREATE OR REPLACE untuk fungsi.
--
-- Rollback dari migrasi ini (kembali ke per-akun): jalankan lagi 018+019
-- setelah membuat ulang akun Auth dan menukar profiles.id ke UID Auth.

-- Urutan penting: policy yang memakai user_id HARUS di-drop dulu sebelum
-- kolom user_id di-drop (Postgres menolak DROP COLUMN kalau ada policy
-- yang bergantung pada kolom itu).

-- ============ 0) Drop dulu semua policy 018/019 yang memakai user_id ============
DROP POLICY IF EXISTS "pengumuman_baca insert milik sendiri" ON public.pengumuman_baca;
DROP POLICY IF EXISTS "pengumuman_baca select pengelola" ON public.pengumuman_baca;
DROP POLICY IF EXISTS "polling_suara insert milik sendiri" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara select milik sendiri" ON public.polling_suara;
DROP POLICY IF EXISTS "tugas_selesai select milik sendiri" ON public.tugas_selesai;

-- ============ 1) pengumuman_baca: user_id -> device_id ============
DELETE FROM public.pengumuman_baca;
ALTER TABLE public.pengumuman_baca DROP CONSTRAINT IF EXISTS pengumuman_baca_pkey;
ALTER TABLE public.pengumuman_baca DROP CONSTRAINT IF EXISTS pengumuman_baca_user_id_fkey;
ALTER TABLE public.pengumuman_baca DROP COLUMN IF EXISTS user_id;
ALTER TABLE public.pengumuman_baca ADD COLUMN IF NOT EXISTS device_id text NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pengumuman_baca_pkey') THEN
    ALTER TABLE public.pengumuman_baca ADD CONSTRAINT pengumuman_baca_pkey PRIMARY KEY (pengumuman_id, device_id);
  END IF;
END $$;

-- ============ 2) polling_suara: user_id -> device_id ============
DELETE FROM public.polling_suara;
ALTER TABLE public.polling_suara DROP CONSTRAINT IF EXISTS polling_suara_pkey;
ALTER TABLE public.polling_suara DROP CONSTRAINT IF EXISTS polling_suara_user_id_fkey;
ALTER TABLE public.polling_suara DROP COLUMN IF EXISTS user_id;
ALTER TABLE public.polling_suara ADD COLUMN IF NOT EXISTS device_id text NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'polling_suara_pkey') THEN
    ALTER TABLE public.polling_suara ADD CONSTRAINT polling_suara_pkey PRIMARY KEY (polling_id, device_id, opsi_id);
  END IF;
END $$;

-- ============ 3) tugas_selesai: user_id kembali nullable (seperti 001) ============
ALTER TABLE public.tugas_selesai ALTER COLUMN user_id DROP NOT NULL;

-- ============ 4) cek_suara_tunggal(): kembali berbasis device_id (013) ============
CREATE OR REPLACE FUNCTION public.cek_suara_tunggal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
declare
  v_jenis text;
  v_ada integer;
begin
  select jenis into v_jenis from public.polling where id = NEW.polling_id;
  if v_jenis = 'tunggal' then
    select count(*) into v_ada
    from public.polling_suara
    where polling_id = NEW.polling_id and device_id = NEW.device_id;
    if v_ada > 0 then
      raise exception 'satu perangkat hanya boleh satu suara di polling tunggal';
    end if;
  end if;
  return NEW;
end;
$function$;
-- Trigger polling_suara_cek_tunggal sudah ada dan tetap menunjuk fungsi ini.

-- ============ 5) ubah_suara_polling(): kembali ke versi device (017) ============
DROP FUNCTION IF EXISTS public.ubah_suara_polling(uuid, uuid[]);
DROP FUNCTION IF EXISTS public.hasil_polling(uuid);
CREATE OR REPLACE FUNCTION public.ubah_suara_polling(
  p_polling_id uuid,
  p_device_id text,
  p_opsi_baru uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
declare
  v_jenis text;
  v_ditutup boolean;
  v_tenggat timestamptz;
  v_jumlah_lama integer;
  v_opsi uuid;
begin
  if p_device_id is null or btrim(p_device_id) = '' then
    raise exception 'device tidak valid';
  end if;
  if p_opsi_baru is null or array_length(p_opsi_baru, 1) is null then
    raise exception 'pilih minimal satu jawaban';
  end if;

  select jenis, ditutup, tenggat into v_jenis, v_ditutup, v_tenggat
  from public.polling where id = p_polling_id;
  if not found then
    raise exception 'polling tidak ditemukan';
  end if;
  if v_ditutup or (v_tenggat is not null and v_tenggat < now()) then
    raise exception 'polling sudah ditutup';
  end if;

  -- Hanya perangkat yang sudah punya suara yang boleh mengubah.
  select count(*) into v_jumlah_lama
  from public.polling_suara
  where polling_id = p_polling_id and device_id = p_device_id;
  if v_jumlah_lama = 0 then
    raise exception 'belum ada suara untuk diubah';
  end if;

  if v_jenis = 'tunggal' and array_length(p_opsi_baru, 1) <> 1 then
    raise exception 'polling tunggal hanya boleh satu pilihan';
  end if;

  -- Semua opsi harus milik polling ini.
  if exists (
    select 1 from unnest(p_opsi_baru) as o(id)
    where not exists (
      select 1 from public.polling_opsi
      where id = o.id and polling_id = p_polling_id
    )
  ) then
    raise exception 'opsi tidak valid';
  end if;

  delete from public.polling_suara
  where polling_id = p_polling_id and device_id = p_device_id;

  foreach v_opsi in array p_opsi_baru loop
    insert into public.polling_suara (polling_id, device_id, opsi_id)
    values (p_polling_id, p_device_id, v_opsi);
  end loop;
end;
$function$;
GRANT EXECUTE ON FUNCTION public.ubah_suara_polling(uuid, text, uuid[]) TO anon, authenticated;

-- ============ 6) RLS pengumuman_baca: kembali ke 013 (device-mode) ============
DROP POLICY IF EXISTS "pengumuman_baca insert milik sendiri" ON public.pengumuman_baca;
DROP POLICY IF EXISTS "pengumuman_baca select pengelola" ON public.pengumuman_baca;
DROP POLICY IF EXISTS "pengumuman_baca select anon" ON public.pengumuman_baca;
DROP POLICY IF EXISTS "pengumuman_baca select login" ON public.pengumuman_baca;
DROP POLICY IF EXISTS "pengumuman_baca insert anon" ON public.pengumuman_baca;
DROP POLICY IF EXISTS "pengumuman_baca insert login" ON public.pengumuman_baca;
CREATE POLICY "pengumuman_baca select anon" ON public.pengumuman_baca
  FOR SELECT TO anon USING (true);
CREATE POLICY "pengumuman_baca select login" ON public.pengumuman_baca
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "pengumuman_baca insert anon" ON public.pengumuman_baca
  FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "pengumuman_baca insert login" ON public.pengumuman_baca
  FOR INSERT TO authenticated WITH CHECK (true);

-- ============ 7) RLS polling_suara: kembali ke 013 + delete (017 rollback) ============
DROP POLICY IF EXISTS "polling_suara insert milik sendiri" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara select milik sendiri" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara select anon" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara select login" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara insert anon" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara insert login" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara delete anon" ON public.polling_suara;
DROP POLICY IF EXISTS "polling_suara delete login" ON public.polling_suara;
CREATE POLICY "polling_suara select anon" ON public.polling_suara
  FOR SELECT TO anon USING (true);
CREATE POLICY "polling_suara select login" ON public.polling_suara
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "polling_suara insert anon" ON public.polling_suara
  FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "polling_suara insert login" ON public.polling_suara
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "polling_suara delete anon" ON public.polling_suara
  FOR DELETE TO anon USING (true);
CREATE POLICY "polling_suara delete login" ON public.polling_suara
  FOR DELETE TO authenticated USING (true);

-- ============ 8) RLS tugas_selesai: select kembali seperti 001 ============
DROP POLICY IF EXISTS "tugas_selesai select milik sendiri" ON public.tugas_selesai;
DROP POLICY IF EXISTS "tugas_selesai select login" ON public.tugas_selesai;
CREATE POLICY "tugas_selesai select login" ON public.tugas_selesai
  FOR SELECT TO authenticated USING (true);
-- Policy lain (semua admin, insert/delete milik sendiri) tidak diubah 018.

-- ============ 9) RLS tugas_selesai_perangkat: kembali ke 012 ============
DROP POLICY IF EXISTS "tugas_selesai_perangkat select anon" ON public.tugas_selesai_perangkat;
DROP POLICY IF EXISTS "tugas_selesai_perangkat select login" ON public.tugas_selesai_perangkat;
DROP POLICY IF EXISTS "tugas_selesai_perangkat insert anon" ON public.tugas_selesai_perangkat;
DROP POLICY IF EXISTS "tugas_selesai_perangkat delete anon" ON public.tugas_selesai_perangkat;
DROP POLICY IF EXISTS "tugas_selesai_perangkat insert login" ON public.tugas_selesai_perangkat;
DROP POLICY IF EXISTS "tugas_selesai_perangkat delete login" ON public.tugas_selesai_perangkat;
CREATE POLICY "tugas_selesai_perangkat select anon" ON public.tugas_selesai_perangkat
  FOR SELECT TO anon USING (true);
CREATE POLICY "tugas_selesai_perangkat select login" ON public.tugas_selesai_perangkat
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "tugas_selesai_perangkat insert anon" ON public.tugas_selesai_perangkat
  FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "tugas_selesai_perangkat delete anon" ON public.tugas_selesai_perangkat
  FOR DELETE TO anon USING (true);
CREATE POLICY "tugas_selesai_perangkat insert login" ON public.tugas_selesai_perangkat
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "tugas_selesai_perangkat delete login" ON public.tugas_selesai_perangkat
  FOR DELETE TO authenticated USING (true);
