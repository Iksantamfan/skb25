-- 049: Wali Kelas BUKAN siswa (baris profiles jabatan 'Wali Kelas').
--
-- Baris wali kelas (Fariz Fadhlillah) ditambahkan ke profiles supaya tampil
-- di /anggota, tapi dia BUKAN siswa sehingga dua hal harus dikecualikan:
-- 1. ringkasan_selesai_tugas: total_anggota harus tetap 23 siswa (bukan 24),
--    supaya /tugas, /dashboard/statistik, dan SKB 25 AI tetap menjawab x/23.
-- 2. nama_tersedia: nama wali kelas tidak boleh diklaim siswa lewat
--    /pilih-nama (dropdown klaim nama harus tetap 23 nama).
-- Perbandingan jabatan case-insensitive + trim, supaya variasi penulisan
-- ('Wali Kelas', 'wali kelas') tetap tertangkap.

create or replace function public.ringkasan_selesai_tugas()
returns table (tugas_id uuid, jumlah bigint, total_anggota bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.id as tugas_id,
    count(s.id) as jumlah,
    (select count(*) from public.profiles
     where lower(trim(coalesce(jabatan, ''))) <> 'wali kelas') as total_anggota
  from public.tugas t
  left join public.tugas_selesai s on s.tugas_id = t.id
  where t.diarsipkan = false
  group by t.id
  order by t.deadline asc;
$$;

grant execute on function public.ringkasan_selesai_tugas() to anon, authenticated;
grant execute on function public.ringkasan_selesai_tugas() to service_role;

create or replace view public.nama_tersedia as
select p.id, p.nama, p.jabatan
from public.profiles p
where lower(trim(coalesce(p.jabatan, ''))) <> 'wali kelas'
  and not exists (
    select 1 from public.member_logins m where m.member_id = p.id
  );

grant select on public.nama_tersedia to anon, authenticated;
