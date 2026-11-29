-- Run once after 001/003. Removes personal map file references; routes remain.
-- Storage binaries are NOT deleted through SQL: use the Storage API/dashboard to remove old objects.
begin;
create or replace function public.save_map_library(library_scope text,payload jsonb,expected_revision bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare current_revision bigint;
begin
 if not public.account_active() or (library_scope<>auth.uid()::text and not(library_scope='shared' and public.account_role()='admin')) then raise exception 'Forbidden';end if;
 if jsonb_typeof(payload)<>'object' or octet_length(payload::text)>16000000 then raise exception 'Invalid manifest';end if;
 if library_scope<>'shared' and (coalesce(jsonb_array_length(payload->'files'),0)>0 or coalesce(jsonb_array_length(payload->'icons'),0)>0 or coalesce(payload->'cloudFiles','{}'::jsonb)<>'{}'::jsonb or coalesce(payload#>'{settings,rows}','{}'::jsonb)<>'{}'::jsonb) then raise exception 'Personal library: routes only';end if;
 perform pg_advisory_xact_lock(hashtextextended(library_scope,1));
 select revision into current_revision from public.map_libraries where scope=library_scope for update;
 if coalesce(current_revision,0)<>expected_revision then raise exception 'CONFLICT: library changed on another device';end if;
 insert into public.map_libraries(scope,owner_id,manifest,revision) values(library_scope,case when library_scope='shared' then null else auth.uid() end,payload,1)
 on conflict(scope) do update set manifest=excluded.manifest,revision=public.map_libraries.revision+1,updated_at=now() returning revision into current_revision;
 return current_revision;
end $$;

update public.map_libraries set manifest=jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(manifest,'{files}','[]'),'{icons}','[]'),'{cloudFiles}','{}'),'{settings}',coalesce(manifest->'settings','{}') || '{"rows":{},"myMarker":null}'::jsonb),'{updated}',to_jsonb(now()::text)),revision=revision+1,updated_at=now() where scope<>'shared';
drop policy if exists files_insert on storage.objects;
create policy files_insert on storage.objects for insert to authenticated with check(bucket_id='flight-library' and public.account_active() and (storage.foldername(name))[1]='shared' and public.account_role()='admin');
create or replace function public.admin_storage_usage() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if public.account_role() is distinct from 'admin' then raise exception 'Administrator only';end if;
 select jsonb_build_object('file_bytes',coalesce(sum(case when (metadata->>'size') ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0),'file_count',count(*),'database_bytes',pg_database_size(current_database())) into result from storage.objects where bucket_id='flight-library';
 return result;
end $$;
revoke all on function public.admin_storage_usage() from public;
grant execute on function public.admin_storage_usage() to authenticated;
commit;
