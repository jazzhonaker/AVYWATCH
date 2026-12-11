-- AVYWATCH database setup: anyone signed in can propose a weak layer (with a photo); moderators approve it.
-- Run AFTER schema.sql. Safe to run again.

alter table public.weak_layers add column if not exists approval text not null default 'approved';
alter table public.weak_layers add column if not exists photo_path text;
alter table public.weak_layers add column if not exists submitted_by uuid references public.profiles(id) on delete set null;
alter table public.weak_layers add column if not exists review_note text not null default '';
alter table public.weak_layers add column if not exists zone_name text;
do $$ begin
  alter table public.weak_layers add constraint weak_layers_approval_check check (approval in ('pending', 'approved', 'rejected'));
exception when duplicate_object then null; end $$;

drop policy if exists "weak layers are public" on public.weak_layers;
drop policy if exists "approved layers are public" on public.weak_layers;
create policy "approved layers are public" on public.weak_layers for select
  using (approval = 'approved' or submitted_by = auth.uid() or public.is_admin());
drop policy if exists "people propose layers with a photo" on public.weak_layers;
create policy "people propose layers with a photo" on public.weak_layers for insert with check (
  auth.uid() = submitted_by and approval = 'pending' and status = 'active'
  and photo_path is not null and photo_path like auth.uid()::text || '/%');
drop policy if exists "people withdraw their pending layers" on public.weak_layers;
create policy "people withdraw their pending layers" on public.weak_layers for delete
  using (auth.uid() = submitted_by and approval <> 'approved');
-- "moderators manage weak layers" (from schema.sql) still lets moderators approve, edit and delete.

grant insert, delete on public.weak_layers to authenticated;
