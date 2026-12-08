-- Migrasi 017: tutup celah hapus suara polling via REST.
--
-- Cabut policy DELETE anon + login di polling_suara: siapa pun bisa hapus
-- semua suara lewat curl. "Ubah pilihan" pindah ke fungsi security
-- definer ubah_suara_polling(): hanya boleh mengganti suara perangkatnya
-- sendiri, hanya kalau perangkat itu SUDAH punya suara di polling itu,
-- dan hanya kalau polling belum ditutup / belum lewat tenggat. Hapus +
-- simpan baru berjalan dalam satu transaksi, jadi tidak ada lagi keadaan
-- suara lama hilang tapi suara baru gagal tersimpan.
--
-- Insert anon TETAP terbuka (mode per perangkat, keterbatasan yang sudah
-- diterima di spec Paket C) — risiko stuffing suara baru tetap ada;
-- yang ditutup di sini hanya penghapusan massal dan pengubahan suara
-- perangkat lain.
--
-- Idempotent: DROP POLICY IF EXISTS, CREATE OR REPLACE FUNCTION.
-- Rollback:
--   drop function if exists public.ubah_suara_polling(uuid, text, uuid[]);
--   create policy "polling_suara delete anon" on public.polling_suara
--     for delete to anon using (true);
--   create policy "polling_suara delete login" on public.polling_suara
--     for delete to authenticated using (true);

drop policy if exists "polling_suara delete anon" on public.polling_suara;
drop policy if exists "polling_suara delete login" on public.polling_suara;

create or replace function public.ubah_suara_polling(
  p_polling_id uuid,
  p_device_id text,
  p_opsi_baru uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
$$;

grant execute on function public.ubah_suara_polling(uuid, text, uuid[]) to anon, authenticated;
