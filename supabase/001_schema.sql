-- Run in Supabase SQL Editor as the project owner. Fresh installation.
begin;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 username text not null unique check (username ~ '^[a-z0-9_]{3,32}$'),
 full_name text not null check (char_length(full_name) between 1 and 100),
 role text not null default 'user' check (role in ('user','moderator','admin')),
 status text not null default 'pending' check (status in ('pending','active','frozen','banned','rejected')),
 reason text not null default '', frozen_until timestamptz,
 created_at timestamptz not null default now(), approved_at timestamptz
);
create schema if not exists private;
revoke all on schema private from public;
create function public.account_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and
 (status='active' or (status='frozen' and frozen_until is not null and frozen_until<=now())))
$$;
create function public.account_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.profiles where id=auth.uid() and public.account_active()
$$;
revoke all on function public.account_active(),public.account_role() from public;
grant execute on function public.account_active(),public.account_role() to authenticated;
create function private.new_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,username,full_name) values(new.id,lower(new.raw_user_meta_data->>'username'),trim(new.raw_user_meta_data->>'full_name'));
 return new;
end $$;
create trigger create_profile after insert on auth.users for each row execute function private.new_profile();
alter table public.profiles enable row level security;
revoke all on public.profiles from anon,authenticated;
grant select on public.profiles to authenticated;
create policy profile_read on public.profiles for select to authenticated using
 (id=auth.uid() or (public.account_role()='admin') or (public.account_role()='moderator' and status<>'pending' and status<>'rejected'));

create table public.workspaces (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 data jsonb not null default '{}'::jsonb check (jsonb_typeof(data)='object'),
 revision bigint not null default 0, updated_at timestamptz not null default now()
);
create table public.map_libraries (
 scope text primary key,
 owner_id uuid references public.profiles(id) on delete cascade,
 manifest jsonb not null default '{}'::jsonb,
 revision bigint not null default 0, updated_at timestamptz not null default now(),
 check ((scope='shared' and owner_id is null) or (owner_id is not null and scope=owner_id::text))
);
insert into public.map_libraries(scope,manifest) values ('shared','{}');
alter table public.workspaces enable row level security;
alter table public.map_libraries enable row level security;
revoke all on public.workspaces,public.map_libraries from anon,authenticated;
grant select on public.workspaces,public.map_libraries to authenticated;
create policy workspace_read on public.workspaces for select to authenticated using(user_id=auth.uid() and public.account_active());
create policy library_read on public.map_libraries for select to authenticated using(public.account_active() and (scope='shared' or owner_id=auth.uid()));

-- Optimistic revisions prevent a second device from silently overwriting changes.
create function public.save_workspace(payload jsonb,expected_revision bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare current_revision bigint;
begin
 if not public.account_active() then raise exception 'Account not active';end if;
 if jsonb_typeof(payload)<>'object' or octet_length(payload::text)>4000000 then raise exception 'Invalid workspace';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select revision into current_revision from public.workspaces where user_id=auth.uid() for update;
 if coalesce(current_revision,0)<>expected_revision then raise exception 'CONFLICT: workspace changed on another device';end if;
 insert into public.workspaces(user_id,data,revision) values(auth.uid(),payload,1)
 on conflict(user_id) do update set data=excluded.data,revision=public.workspaces.revision+1,updated_at=now() returning revision into current_revision;
 return current_revision;
end $$;
create function public.save_map_library(library_scope text,payload jsonb,expected_revision bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare current_revision bigint;
begin
 if not public.account_active() or (library_scope<>auth.uid()::text and not(library_scope='shared' and public.account_role() in ('admin','moderator'))) then raise exception 'Forbidden';end if;
 if jsonb_typeof(payload)<>'object' or octet_length(payload::text)>16000000 then raise exception 'Invalid manifest';end if;
 perform pg_advisory_xact_lock(hashtextextended(library_scope,1));
 select revision into current_revision from public.map_libraries where scope=library_scope for update;
 if coalesce(current_revision,0)<>expected_revision then raise exception 'CONFLICT: library changed on another device';end if;
 insert into public.map_libraries(scope,owner_id,manifest,revision) values(library_scope,case when library_scope='shared' then null else auth.uid() end,payload,1)
 on conflict(scope) do update set manifest=excluded.manifest,revision=public.map_libraries.revision+1,updated_at=now() returning revision into current_revision;
 return current_revision;
end $$;
create table public.admin_audit (
 id bigint generated always as identity primary key,actor uuid, target uuid,
 action text not null, reason text not null default '',created_at timestamptz not null default now()
);
alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon,authenticated;
grant select on public.admin_audit to authenticated;
create policy audit_admin on public.admin_audit for select to authenticated using(public.account_role()='admin');
create function public.admin_action(target_id uuid,operation text,explanation text default '',until_time timestamptz default null) returns void language plpgsql security definer set search_path='' as $$
declare target public.profiles;
begin
 if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;
 -- Serialise role/status administration, including simultaneous last-admin operations.
 perform pg_advisory_xact_lock(240024);
 select * into target from public.profiles where id=target_id for update;
 if target.id is null then raise exception 'Unknown user';end if;
 if target.id=auth.uid() then raise exception 'Cannot modify your own account here';end if;
 if target.role='admin' then raise exception 'Manage administrator accounts through the project owner';end if;
 if operation='approve' and target.status='pending' then
  update public.profiles set status='active',approved_at=now(),reason='',frozen_until=null where id=target_id;
 elsif operation='reject' and target.status in ('pending','rejected') then
  update public.profiles set status='rejected',reason=left(explanation,500) where id=target_id;
 elsif operation in ('ban','freeze') and target.status<>'pending' and target.status<>'rejected' then
  if length(trim(explanation))<1 then raise exception 'Reason required';end if;
  if operation='freeze' and until_time is not null and until_time<=now() then raise exception 'Future date required';end if;
  update public.profiles set status=case when operation='ban' then 'banned' else 'frozen' end,reason=left(explanation,500),frozen_until=case when operation='freeze' then until_time else null end where id=target_id;
 elsif operation='restore' and target.status in ('banned','frozen') then
  update public.profiles set status='active',reason='',frozen_until=null where id=target_id;
 elsif operation in ('make_moderator','remove_moderator') and target.status<>'pending' and target.status<>'rejected' then
  update public.profiles set role=case when operation='make_moderator' then 'moderator' else 'user' end where id=target_id;
 else raise exception 'Invalid transition';end if;
 insert into public.admin_audit(actor,target,action,reason) values(auth.uid(),target_id,operation,left(explanation,500));
end $$;
revoke all on function public.save_workspace(jsonb,bigint),public.save_map_library(text,jsonb,bigint),public.admin_action(uuid,text,text,timestamptz) from public;
grant execute on function public.save_workspace(jsonb,bigint),public.save_map_library(text,jsonb,bigint),public.admin_action(uuid,text,text,timestamptz) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit) values('flight-library','flight-library',false,null) on conflict(id) do nothing;
create policy files_read on storage.objects for select to authenticated using(bucket_id='flight-library' and public.account_active() and ((storage.foldername(name))[1]='shared' or (storage.foldername(name))[1]=auth.uid()::text));
create policy files_insert on storage.objects for insert to authenticated with check(bucket_id='flight-library' and public.account_active() and ((storage.foldername(name))[1]=auth.uid()::text or ((storage.foldername(name))[1]='shared' and public.account_role() in ('admin','moderator'))));
-- Content-addressed files are immutable. Only manifests are replaced atomically.
-- No browser UPDATE/DELETE grants for storage: avoids breaking a concurrently published manifest.
commit;
