-- AVYWATCH database setup: verified certifications and content reports.
-- Run AFTER schema.sql and community_trips.sql. Safe to run again.

-- ---------- Certifications ----------
create table if not exists public.certifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  type text not null check (char_length(type) between 1 and 60),
  issuer text not null check (char_length(issuer) between 1 and 80),
  completed_on date not null,
  file_path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text not null default '' check (char_length(review_note) <= 200),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists certifications_user_idx on public.certifications (user_id);

alter table public.certifications enable row level security;
-- Everyone can see approved certifications (for badges). People see their own; moderators see all.
drop policy if exists "approved certifications are public" on public.certifications;
create policy "approved certifications are public" on public.certifications for select
  using (status = 'approved' or auth.uid() = user_id or public.is_admin());
-- People submit their own, always as pending.
drop policy if exists "people submit their own certifications" on public.certifications;
create policy "people submit their own certifications" on public.certifications for insert
  with check (auth.uid() = user_id and status = 'pending' and reviewed_by is null);
-- Only moderators approve or reject.
drop policy if exists "moderators review certifications" on public.certifications;
create policy "moderators review certifications" on public.certifications for update
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "people remove their own certifications" on public.certifications;
create policy "people remove their own certifications" on public.certifications for delete
  using (auth.uid() = user_id or public.is_admin());

-- Certificate files live in a PRIVATE bucket: only the owner and moderators can open them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certs', 'certs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists "people upload their own certificates" on storage.objects;
create policy "people upload their own certificates" on storage.objects for insert to authenticated
  with check (bucket_id = 'certs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "owners and moderators open certificates" on storage.objects;
create policy "owners and moderators open certificates" on storage.objects for select to authenticated
  using (bucket_id = 'certs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "owners delete their certificates" on storage.objects;
create policy "owners delete their certificates" on storage.objects for delete to authenticated
  using (bucket_id = 'certs' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Reports ----------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('observation', 'post', 'comment')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 60),
  details text not null default '' check (char_length(details) <= 300),
  excerpt text not null default '' check (char_length(excerpt) <= 300),
  author_id uuid,
  status text not null default 'open' check (status in ('open', 'removed', 'dismissed')),
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
drop policy if exists "people file reports as themselves" on public.reports;
create policy "people file reports as themselves" on public.reports for insert
  with check (auth.uid() = reporter_id and status = 'open');
drop policy if exists "moderators read reports" on public.reports;
create policy "moderators read reports" on public.reports for select using (public.is_admin());
drop policy if exists "moderators handle reports" on public.reports;
create policy "moderators handle reports" on public.reports for update using (public.is_admin()) with check (public.is_admin());

-- ---------- Access for the website ----------
grant select on public.certifications to anon, authenticated;
grant insert, update, delete on public.certifications to authenticated;
grant insert, select, update on public.reports to authenticated;
