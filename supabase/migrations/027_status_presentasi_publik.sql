-- 027_status_presentasi_publik.sql
-- Aturan guru (Iksan 2026-11-21): status presentasi bisa diubah dari halaman
-- publik, supaya kelompok yang presentasi itu sendiri yang menandai — tanpa
-- login admin.
--
-- Anon TIDAK diberi hak UPDATE langsung ke tabel kelompok_presentasi
-- (itu memungkinkan siapa pun mengubah nama/judul/mapel). Perubahan status
-- hanya lewat RPC ini, yang hanya menyentuh kolom `status` pada baris yang
-- belum diarsipkan, dan hanya menerima 'belum'/'sudah'.

create or replace function public.set_status_kelompok_presentasi(
  p_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_terubah integer;
begin
  if p_status is null or p_status not in ('belum', 'sudah') then
    raise exception 'status tidak valid';
  end if;

  update public.kelompok_presentasi
    set status = p_status
    where id = p_id
      and diarsipkan = false;

  get diagnostics v_terubah = row_count;
  return v_terubah > 0;
end;
$$;

grant execute on function public.set_status_kelompok_presentasi(uuid, text)
  to anon, authenticated;
