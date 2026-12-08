-- 050_ai_foto_vision.sql — penanda foto di riwayat SKB 25 AI (vision v10.54).
-- ai_pesan.ada_foto: true bila pesan user itu dikirim bersama foto.
-- Base64 foto TIDAK PERNAH disimpan (hanya penanda) — foto hanya hidup
-- di request ke provider lalu dibuang.
alter table public.ai_pesan
  add column if not exists ada_foto boolean not null default false;

-- ai_ambil_pesan: kembalikan ada_foto supaya riwayat menampilkan
-- penanda "[Foto]" pada pesan berfoto (tanpa menyimpan gambarnya).
-- Return type berubah (kolom baru) -> DROP dulu, baru CREATE.
drop function if exists public.ai_ambil_pesan(uuid, int);
create or replace function public.ai_ambil_pesan(p_percakapan_id uuid, p_batas int default 50)
returns table (id uuid, peran text, isi text, model text, provider text, dibuat_pada timestamptz, ada_foto boolean)
language sql
security definer
set search_path = public
stable as $$
  select m.id, m.peran, m.isi, m.model, m.provider, m.dibuat_pada, m.ada_foto
  from public.ai_pesan m
  join public.ai_percakapan p on p.id = m.percakapan_id
  where p.id = p_percakapan_id and p.user_id = auth.uid()
  order by m.dibuat_pada asc
  limit greatest(1, least(coalesce(p_batas, 50), 100));
$$;
revoke execute on function public.ai_ambil_pesan(uuid, int) from anon, public;
grant execute on function public.ai_ambil_pesan(uuid, int) to authenticated;
