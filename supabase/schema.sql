-- AVYWATCH database setup, phase 2.
-- Paste this whole file into Supabase → SQL Editor → New query, then click Run.
-- It is safe to run again: it only creates what's missing and refreshes the security rules.

create extension if not exists pgcrypto;

-- ---------- People ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 60),
  headline text not null default '' check (char_length(headline) <= 90),
  home_zone text,
  bio text not null default '' check (char_length(bio) <= 800),
  training text not null default '' check (char_length(training) <= 80),
  activities text[] not null default '{}',
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Site moderators. Add yourself after you first sign in (see the bottom of this file).
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Every new account gets an empty profile.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Weak layers (managed by moderators) ----------
create table if not exists public.weak_layers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  buried_on date not null,
  description text not null default '' check (char_length(description) <= 600),
  status text not null default 'active' check (status in ('active', 'dormant', 'inactive')),
  created_at timestamptz not null default now()
);

-- ---------- Field observations ----------
create table if not exists public.observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  zone_id text,
  zone_name text,
  observed_at timestamptz not null,
  location_name text not null check (char_length(location_name) between 1 and 120),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  elev_ft integer,
  aspect text check (aspect is null or aspect in ('N','NE','E','SE','S','SW','W','NW')),
  tags text[] not null default '{}',
  notes text not null default '' check (char_length(notes) <= 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 4),
  layer_id uuid references public.weak_layers(id) on delete set null,
  layer_result text,
  created_at timestamptz not null default now()
);
create index if not exists observations_observed_at_idx on public.observations (observed_at desc);
create index if not exists observations_user_idx on public.observations (user_id);

-- ---------- Security rules ----------
alter table public.profiles enable row level security;
alter table public.admins enable row level security;
alter table public.weak_layers enable row level security;
alter table public.observations enable row level security;

drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);
drop policy if exists "people edit their own profile" on public.profiles;
create policy "people edit their own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists "people create their own profile" on public.profiles;
create policy "people create their own profile" on public.profiles for insert with check (auth.uid() = id);

drop policy if exists "moderators see the moderator list" on public.admins;
create policy "moderators see the moderator list" on public.admins for select using (public.is_admin());

drop policy if exists "weak layers are public" on public.weak_layers;
create policy "weak layers are public" on public.weak_layers for select using (true);
drop policy if exists "moderators manage weak layers" on public.weak_layers;
create policy "moderators manage weak layers" on public.weak_layers for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "observations are public" on public.observations;
create policy "observations are public" on public.observations for select using (true);
drop policy if exists "people post as themselves" on public.observations;
create policy "people post as themselves" on public.observations for insert with check (auth.uid() = user_id);
drop policy if exists "authors and moderators edit" on public.observations;
create policy "authors and moderators edit" on public.observations for update using (auth.uid() = user_id or public.is_admin()) with check (auth.uid() = user_id or public.is_admin());
drop policy if exists "authors and moderators delete" on public.observations;
create policy "authors and moderators delete" on public.observations for delete using (auth.uid() = user_id or public.is_admin());

-- Newer Supabase projects don't give the website access to new tables automatically.
-- These grants switch access on; the security rules above still decide who can see and change what.
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.weak_layers, public.observations to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.observations to authenticated;
grant insert, update, delete on public.weak_layers to authenticated;
grant select on public.admins to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- Photo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "photos are public" on storage.objects;
create policy "photos are public" on storage.objects for select using (bucket_id = 'photos');
drop policy if exists "people upload into their own folder" on storage.objects;
create policy "people upload into their own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "people delete their own photos" on storage.objects;
create policy "people delete their own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Live updates ----------
do $$ begin
  alter publication supabase_realtime add table public.observations;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- ---------- Make yourself a moderator ----------
-- After you sign in to AVYWATCH once, run this line by itself with your email in it:
--   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
