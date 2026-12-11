-- AVYWATCH database setup: private direct messages. Run AFTER certs_reports.sql. Safe to run again.
-- Only the sender and the recipient can read a message. Moderators only see a message if someone reports it.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  post_id uuid references public.posts(id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists messages_pair_idx on public.messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at);
create index if not exists messages_recipient_idx on public.messages (recipient_id, read_at);

create table if not exists public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

alter table public.messages enable row level security;
alter table public.blocks enable row level security;

drop policy if exists "only the two people see a message" on public.messages;
create policy "only the two people see a message" on public.messages for select
  using (auth.uid() = sender_id or auth.uid() = recipient_id);
drop policy if exists "people send as themselves unless blocked" on public.messages;
create policy "people send as themselves unless blocked" on public.messages for insert with check (
  auth.uid() = sender_id and read_at is null
  and not exists (select 1 from public.blocks b where b.blocker_id = recipient_id and b.blocked_id = auth.uid()));
drop policy if exists "recipients mark messages read" on public.messages;
create policy "recipients mark messages read" on public.messages for update
  using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);
drop policy if exists "senders and moderators delete messages" on public.messages;
create policy "senders and moderators delete messages" on public.messages for delete
  using (auth.uid() = sender_id or public.is_admin());

drop policy if exists "people manage their own blocks" on public.blocks;
create policy "people manage their own blocks" on public.blocks for all
  using (auth.uid() = blocker_id) with check (auth.uid() = blocker_id);

grant select, insert, delete on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant select, insert, delete on public.blocks to authenticated;

-- Messages can be reported too.
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check check (kind in ('observation', 'post', 'comment', 'message'));

do $$ begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; when undefined_object then null; end $$;
