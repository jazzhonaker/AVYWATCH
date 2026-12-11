-- AVYWATCH database setup: private communities with join requests.
-- Run AFTER community_trips.sql. Safe to run again.

alter table public.groups add column if not exists is_private boolean not null default false;
alter table public.group_members add column if not exists status text not null default 'member';
do $$ begin
  alter table public.group_members add constraint group_members_status_check check (status in ('member', 'pending'));
exception when duplicate_object then null; end $$;

-- Who can see inside a group: anyone for public groups; for private ones, its members, its creator and moderators.
create or replace function public.can_see_group(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = gid and (
      not g.is_private
      or g.created_by = auth.uid()
      or public.is_admin()
      or exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = auth.uid() and m.status = 'member')
    )
  );
$$;
create or replace function public.is_group_owner(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid());
$$;
create or replace function public.is_group_member(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = auth.uid() and m.status = 'member');
$$;
grant execute on function public.can_see_group(uuid), public.is_group_owner(uuid), public.is_group_member(uuid) to anon, authenticated;

-- Groups themselves (name, description, private or not) stay listed so people can find them and ask to join.

-- Memberships: your own rows, members of groups you can see, and join requests for groups you own.
drop policy if exists "memberships are public" on public.group_members;
drop policy if exists "memberships visible to those who can see the group" on public.group_members;
create policy "memberships visible to those who can see the group" on public.group_members for select
  using (auth.uid() = user_id or public.can_see_group(group_id) or public.is_group_owner(group_id));
-- Joining: public groups join straight away; private groups start as a request (the creator joins their own as a member).
drop policy if exists "people join as themselves" on public.group_members;
create policy "people join as themselves" on public.group_members for insert with check (
  auth.uid() = user_id and (
    (status = 'member' and (exists (select 1 from public.groups g where g.id = group_id and not g.is_private) or public.is_group_owner(group_id)))
    or (status = 'pending' and exists (select 1 from public.groups g where g.id = group_id and g.is_private))
  ));
-- The group's creator (or a moderator) approves requests.
drop policy if exists "owners approve requests" on public.group_members;
create policy "owners approve requests" on public.group_members for update
  using (public.is_group_owner(group_id) or public.is_admin()) with check (public.is_group_owner(group_id) or public.is_admin());
drop policy if exists "people leave, moderators remove" on public.group_members;
drop policy if exists "people leave, owners and moderators remove" on public.group_members;
create policy "people leave, owners and moderators remove" on public.group_members for delete
  using (auth.uid() = user_id or public.is_group_owner(group_id) or public.is_admin());

-- Posts in private groups are only visible to members.
drop policy if exists "posts are public" on public.posts;
drop policy if exists "posts visible to those who can see the group" on public.posts;
create policy "posts visible to those who can see the group" on public.posts for select using (public.can_see_group(group_id));
drop policy if exists "members post as themselves" on public.posts;
create policy "members post as themselves" on public.posts for insert with check (auth.uid() = user_id and public.is_group_member(group_id));

drop policy if exists "comments are public" on public.comments;
drop policy if exists "comments visible with their post" on public.comments;
create policy "comments visible with their post" on public.comments for select
  using (exists (select 1 from public.posts p where p.id = post_id and public.can_see_group(p.group_id)));
drop policy if exists "signed-in people comment as themselves" on public.comments;
create policy "signed-in people comment as themselves" on public.comments for insert
  with check (auth.uid() = user_id and exists (select 1 from public.posts p where p.id = post_id and public.can_see_group(p.group_id)));

drop policy if exists "interest is public" on public.post_interest;
drop policy if exists "interest visible with its post" on public.post_interest;
create policy "interest visible with its post" on public.post_interest for select
  using (exists (select 1 from public.posts p where p.id = post_id and public.can_see_group(p.group_id)));

grant update on public.group_members to authenticated;
