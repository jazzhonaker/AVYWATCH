-- AVYWATCH database setup: friends. Run AFTER messages.sql. Safe to run again.
-- Friend lists are private: you only see your own requests and friendships.

create table if not exists public.friendships (
  requester_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
alter table public.friendships enable row level security;

drop policy if exists "you see your own friendships" on public.friendships;
create policy "you see your own friendships" on public.friendships for select
  using (auth.uid() = requester_id or auth.uid() = addressee_id);
drop policy if exists "you send friend requests as yourself" on public.friendships;
create policy "you send friend requests as yourself" on public.friendships for insert with check (
  auth.uid() = requester_id and status = 'pending' and accepted_at is null
  and not exists (select 1 from public.friendships f where f.requester_id = addressee_id and f.addressee_id = auth.uid())
  and not exists (select 1 from public.blocks b where b.blocker_id = addressee_id and b.blocked_id = auth.uid()));
drop policy if exists "the other person accepts" on public.friendships;
create policy "the other person accepts" on public.friendships for update
  using (auth.uid() = addressee_id) with check (auth.uid() = addressee_id and status = 'accepted');
drop policy if exists "either person can remove" on public.friendships;
create policy "either person can remove" on public.friendships for delete
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

grant select, insert, delete on public.friendships to authenticated;
grant update (status, accepted_at) on public.friendships to authenticated;

do $$ begin alter publication supabase_realtime add table public.friendships; exception when duplicate_object then null; when undefined_object then null; end $$;
