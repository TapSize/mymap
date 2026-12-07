-- PDF Library: run once after migrations 001–004. Private files; server-enforced permissions.
begin;
create table if not exists public.pdf_folders(
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 120),
 visibility text not null default 'all' check(visibility in ('all','selected')), closed boolean not null default false,
 created_at timestamptz not null default now());
create table if not exists public.pdf_folder_members(folder_id uuid references public.pdf_folders on delete cascade,user_id uuid references public.profiles on delete cascade,primary key(folder_id,user_id));
create table if not exists public.pdf_documents(
 id uuid primary key,folder_id uuid not null references public.pdf_folders on delete cascade,
 name text not null check(length(trim(name)) between 1 and 180),storage_path text unique not null,
 size_bytes bigint not null check(size_bytes between 1 and 50000000),uploaded_by uuid references public.profiles on delete set null,created_at timestamptz not null default now());
alter table public.pdf_folders enable row level security;
alter table public.pdf_folder_members enable row level security;
alter table public.pdf_documents enable row level security;
create or replace function public.pdf_can_read(fid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.account_active() and exists(select 1 from public.pdf_folders f where f.id=fid and (public.account_role()='admin' or (not f.closed and (f.visibility='all' or exists(select 1 from public.pdf_folder_members m where m.folder_id=f.id and m.user_id=auth.uid()))))) $$;
create or replace function public.pdf_path_folder(p text) returns uuid language plpgsql immutable set search_path='' as $$
begin
 if p !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' then return null;end if;
 return split_part(p,'/',1)::uuid;
 exception when invalid_text_representation then return null;
end $$;
create policy pdf_folders_read on public.pdf_folders for select to authenticated using(public.account_active());
create policy pdf_members_read on public.pdf_folder_members for select to authenticated using(public.account_active() and (public.account_role()='admin' or user_id=auth.uid()));
create policy pdf_documents_read on public.pdf_documents for select to authenticated using(public.pdf_can_read(folder_id));
grant select on public.pdf_folders,public.pdf_folder_members,public.pdf_documents to authenticated;
revoke insert,update,delete on public.pdf_folders,public.pdf_folder_members,public.pdf_documents from authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('pdf-library','pdf-library',false,50000000,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=50000000,allowed_mime_types=array['application/pdf'];
create policy pdf_objects_read on storage.objects for select to authenticated using(bucket_id='pdf-library' and public.pdf_can_read(public.pdf_path_folder(name)));
create policy pdf_objects_insert on storage.objects for insert to authenticated with check(bucket_id='pdf-library' and public.account_active() and public.account_role() in ('admin','moderator') and public.pdf_can_read(public.pdf_path_folder(name)) and split_part(name,'/',2)=auth.uid()::text);
create policy pdf_objects_delete on storage.objects for delete to authenticated using(bucket_id='pdf-library' and public.account_role()='admin');
create or replace function public.pdf_save_folder(fid uuid,folder_name text,access_mode text,is_closed boolean,members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;
 if fid is null then insert into public.pdf_folders(name,visibility,closed) values(trim(folder_name),access_mode,is_closed) returning id into result;
 else update public.pdf_folders set name=trim(folder_name),visibility=access_mode,closed=is_closed where id=fid returning id into result;if result is null then raise exception 'Folder not found';end if;end if;
 delete from public.pdf_folder_members where folder_id=result;
 insert into public.pdf_folder_members select result,p.id from public.profiles p where p.id=any(coalesce(members,array[]::uuid[])) and p.status not in ('pending','rejected','banned');
 return result;
end $$;
create or replace function public.pdf_register_file(fid uuid,p text,file_name text) returns uuid language plpgsql security definer set search_path='' as $$
declare n bigint; result uuid; f public.pdf_folders;
begin
 select * into f from public.pdf_folders where id=fid for update;
 if not public.account_active() or public.account_role() not in ('admin','moderator') or not public.pdf_can_read(fid) or public.pdf_path_folder(p) is distinct from fid or split_part(p,'/',2)<>auth.uid()::text then raise exception 'Forbidden';end if;
 select case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint end into n from storage.objects where bucket_id='pdf-library' and name=p;
 if n is null or n<1 or n>50000000 then raise exception 'PDF upload missing or invalid size';end if;
 result=replace(split_part(p,'/',3),'.pdf','')::uuid;
 insert into public.pdf_documents(id,folder_id,name,storage_path,size_bytes,uploaded_by) values(result,fid,trim(file_name),p,n,auth.uid());return result;
end $$;
create or replace function public.pdf_rename_file(did uuid,file_name text) returns void language plpgsql security definer set search_path='' as $$
begin if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;update public.pdf_documents set name=trim(file_name) where id=did;if not found then raise exception 'File not found';end if;end $$;
create or replace function public.pdf_delete_file(did uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;
 if exists(select 1 from public.pdf_documents d join storage.objects o on o.name=d.storage_path and o.bucket_id='pdf-library' where d.id=did) then raise exception 'Remove file through Storage API first';end if;
 delete from public.pdf_documents where id=did;
end $$;
create or replace function public.pdf_folder_objects(fid uuid) returns setof text language plpgsql stable security definer set search_path='' as $$
begin if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;return query select name from storage.objects where bucket_id='pdf-library' and public.pdf_path_folder(name)=fid;end $$;
create or replace function public.pdf_delete_folder(fid uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;
 perform 1 from public.pdf_folders where id=fid for update;
 if exists(select 1 from storage.objects where bucket_id='pdf-library' and public.pdf_path_folder(name)=fid) then raise exception 'Remove folder files through Storage API first';end if;
 delete from public.pdf_folders where id=fid;
end $$;
create or replace function public.pdf_library_usage() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.account_active() then raise exception 'Active account required';end if;
 select jsonb_build_object('bytes',coalesce(sum(case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::bigint else 0 end),0),'files',count(*),'folders',coalesce((select jsonb_object_agg(id::text,jsonb_build_object('bytes',coalesce((select sum(case when x.metadata->>'size' ~ '^[0-9]+$' then (x.metadata->>'size')::bigint else 0 end) from storage.objects x where x.bucket_id='pdf-library' and public.pdf_path_folder(x.name)=f.id),0),'files',(select count(*) from public.pdf_documents d where d.folder_id=f.id))) from public.pdf_folders f where public.pdf_can_read(f.id)),'{}'::jsonb)) into result from storage.objects o where o.bucket_id='pdf-library' and (public.account_role()='admin' or public.pdf_can_read(public.pdf_path_folder(o.name)));
 return result;
end $$;
create or replace function public.admin_storage_usage() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;
 return (select jsonb_build_object('file_bytes',coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0),'file_count',count(*),'database_bytes',pg_database_size(current_database())) from storage.objects where bucket_id in ('flight-library','pdf-library'));
end $$;
revoke all on function public.pdf_can_read(uuid),public.pdf_path_folder(text),public.pdf_save_folder(uuid,text,text,boolean,uuid[]),public.pdf_register_file(uuid,text,text),public.pdf_rename_file(uuid,text),public.pdf_delete_file(uuid),public.pdf_folder_objects(uuid),public.pdf_delete_folder(uuid),public.pdf_library_usage() from public;
grant execute on function public.pdf_can_read(uuid),public.pdf_path_folder(text),public.pdf_save_folder(uuid,text,text,boolean,uuid[]),public.pdf_register_file(uuid,text,text),public.pdf_rename_file(uuid,text),public.pdf_delete_file(uuid),public.pdf_folder_objects(uuid),public.pdf_delete_folder(uuid),public.pdf_library_usage() to authenticated;
commit;
