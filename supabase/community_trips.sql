-- AVYWATCH database setup, phases 3 and 4: Community and Plan a trip.
-- Run this AFTER schema.sql. Paste into Supabase → SQL Editor → New query, then click Run.
-- Safe to run again.

-- ---------- Community groups ----------
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  zone_id text,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  type text not null default 'conditions' check (type in ('conditions', 'partner', 'question')),
  body text not null check (char_length(body) between 1 and 2000),
  trip_date date,
  trip_area text check (trip_area is null or char_length(trip_area) <= 80),
  trip_level text check (trip_level is null or char_length(trip_level) <= 60),
  trip_spots integer check (trip_spots is null or trip_spots between 1 and 8),
  created_at timestamptz not null default now()
);
create index if not exists posts_created_idx on public.posts (created_at desc);

create table if not exists public.post_interest (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

-- ---------- Private: emergency contacts and trip plans ----------
create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  relationship text not null default '' check (char_length(relationship) <= 40),
  phone text not null check (char_length(phone) between 3 and 30),
  email text not null default '' check (char_length(email) <= 80),
  created_at timestamptz not null default now()
);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  start_at timestamptz not null,
  due_at timestamptz not null,
  party text not null default '' check (char_length(party) <= 200),
  notes text not null default '' check (char_length(notes) <= 1000),
  route jsonb not null default '[]',
  summary text not null default '' check (char_length(summary) <= 200),
  contact_ids uuid[] not null default '{}',
  status text not null default 'planned' check (status in ('planned', 'out', 'back')),
  left_at timestamptz,
  back_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- Security rules ----------
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.posts enable row level security;
alter table public.post_interest enable row level security;
alter table public.comments enable row level security;
alter table public.emergency_contacts enable row level security;
alter table public.trips enable row level security;

drop policy if exists "groups are public" on public.groups;
create policy "groups are public" on public.groups for select using (true);
drop policy if exists "signed-in people create groups" on public.groups;
create policy "signed-in people create groups" on public.groups for insert with check (auth.uid() = created_by);
drop policy if exists "creators and moderators edit groups" on public.groups;
create policy "creators and moderators edit groups" on public.groups for update using (auth.uid() = created_by or public.is_admin()) with check (auth.uid() = created_by or public.is_admin());
drop policy if exists "creators and moderators delete groups" on public.groups;
create policy "creators and moderators delete groups" on public.groups for delete using (auth.uid() = created_by or public.is_admin());

drop policy if exists "memberships are public" on public.group_members;
create policy "memberships are public" on public.group_members for select using (true);
drop policy if exists "people join as themselves" on public.group_members;
create policy "people join as themselves" on public.group_members for insert with check (auth.uid() = user_id);
drop policy if exists "people leave, moderators remove" on public.group_members;
create policy "people leave, moderators remove" on public.group_members for delete using (auth.uid() = user_id or public.is_admin());

drop policy if exists "posts are public" on public.posts;
create policy "posts are public" on public.posts for select using (true);
drop policy if exists "members post as themselves" on public.posts;
create policy "members post as themselves" on public.posts for insert with check (
  auth.uid() = user_id and exists (select 1 from public.group_members m where m.group_id = posts.group_id and m.user_id = auth.uid()));
drop policy if exists "authors edit posts" on public.posts;
create policy "authors edit posts" on public.posts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "authors and moderators delete posts" on public.posts;
create policy "authors and moderators delete posts" on public.posts for delete using (auth.uid() = user_id or public.is_admin());

drop policy if exists "interest is public" on public.post_interest;
create policy "interest is public" on public.post_interest for select using (true);
drop policy if exists "people mark their own interest" on public.post_interest;
create policy "people mark their own interest" on public.post_interest for insert with check (auth.uid() = user_id);
drop policy if exists "people remove their own interest" on public.post_interest;
create policy "people remove their own interest" on public.post_interest for delete using (auth.uid() = user_id);

drop policy if exists "comments are public" on public.comments;
create policy "comments are public" on public.comments for select using (true);
drop policy if exists "signed-in people comment as themselves" on public.comments;
create policy "signed-in people comment as themselves" on public.comments for insert with check (auth.uid() = user_id);
drop policy if exists "authors and moderators delete comments" on public.comments;
create policy "authors and moderators delete comments" on public.comments for delete using (auth.uid() = user_id or public.is_admin());

-- Emergency contacts and trips are visible only to their owner.
drop policy if exists "only you see your contacts" on public.emergency_contacts;
create policy "only you see your contacts" on public.emergency_contacts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "only you see your trips" on public.trips;
create policy "only you see your trips" on public.trips for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- Access for the website ----------
grant select on public.groups, public.group_members, public.posts, public.post_interest, public.comments to anon, authenticated;
grant insert, update, delete on public.groups, public.posts to authenticated;
grant insert, delete on public.group_members, public.post_interest, public.comments to authenticated;
grant select, insert, update, delete on public.emergency_contacts, public.trips to authenticated;

-- ---------- Live updates ----------
do $$ begin alter publication supabase_realtime add table public.posts; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.comments; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.post_interest; exception when duplicate_object then null; when undefined_object then null; end $$;
