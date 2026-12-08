-- 008_push_subscriptions_update.sql
-- Perbaikan 2026-11-19: langganan pertama Iksan TERSIMPAN di tabel tapi
-- frontend melaporkan "gagal" — penyebab: upsert/insert Supabase
-- mengembalikan baris yang baru ditulis, dan role anon tidak punya
-- policy SELECT, jadi request error walau barisnya masuk. Frontend
-- sekarang memakai returning minimal + insert lalu update saat konflik;
-- update butuh policy ini. Aman diulang.

drop policy if exists "push update siapa saja" on public.push_subscriptions;
create policy "push update siapa saja" on public.push_subscriptions
  for update to anon, authenticated using (true) with check (true);
