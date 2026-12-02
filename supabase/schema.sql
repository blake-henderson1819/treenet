-- treenet.club logbook: run once in Supabase > SQL Editor.
-- Public (anon) can: read entries, insert entries, upload photos. Nobody but you (dashboard / service key) can edit or delete.

create table if not exists public.entries (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  name        text check (name is null or char_length(name) <= 40),
  message     text not null default '' check (char_length(message) <= 500),
  photo_path  text check (photo_path is null or (char_length(photo_path) <= 120 and photo_path ~ '^[0-9]{4}-[0-9]{2}/[0-9a-zA-Z-]+\.(webp|jpg)$')),
  check (char_length(btrim(message)) > 0 or photo_path is not null)
);
create index if not exists entries_created_at_idx on public.entries (created_at desc);

alter table public.entries enable row level security;
drop policy if exists "public read"   on public.entries;
drop policy if exists "public insert" on public.entries;
create policy "public read"   on public.entries for select to anon using (true);
create policy "public insert" on public.entries for insert to anon with check (true);
-- no update / delete policies => anon cannot change or remove anything.
revoke all on public.entries from anon;
grant select, insert on public.entries to anon;

-- Server-side flood guard: at most 30 new entries per minute site-wide.
create or replace function public.entries_rate_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.entries where created_at > now() - interval '1 minute') >= 30 then
    raise exception 'slow down';
  end if;
  return new;
end $$;
revoke all on function public.entries_rate_limit() from public;
drop trigger if exists entries_rate_limit on public.entries;
create trigger entries_rate_limit before insert on public.entries for each row execute function public.entries_rate_limit();

-- Photo bucket: public read, anon may upload (max 2 MB, webp/jpeg only), nobody but you may delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 2097152, array['image/webp','image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/webp','image/jpeg'];

drop policy if exists "photos anon upload" on storage.objects;
create policy "photos anon upload" on storage.objects for insert to anon with check (bucket_id = 'photos');
-- (public buckets serve files by URL without a select policy; listing the bucket stays disabled.)
