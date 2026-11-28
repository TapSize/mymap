-- Apply once to the existing Supabase project. Shared library editing is now admin-only.
begin;
create or replace function public.save_map_library(library_scope text,payload jsonb,expected_revision bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare current_revision bigint;
begin
 if not public.account_active() or (library_scope<>auth.uid()::text and not(library_scope='shared' and public.account_role()='admin')) then raise exception 'Forbidden';end if;
 if jsonb_typeof(payload)<>'object' or octet_length(payload::text)>16000000 then raise exception 'Invalid manifest';end if;
 perform pg_advisory_xact_lock(hashtextextended(library_scope,1));
 select revision into current_revision from public.map_libraries where scope=library_scope for update;
 if coalesce(current_revision,0)<>expected_revision then raise exception 'CONFLICT: library changed on another device';end if;
 insert into public.map_libraries(scope,owner_id,manifest,revision) values(library_scope,case when library_scope='shared' then null else auth.uid() end,payload,1)
 on conflict(scope) do update set manifest=excluded.manifest,revision=public.map_libraries.revision+1,updated_at=now() returning revision into current_revision;
 return current_revision;
end $$;
drop policy if exists files_insert on storage.objects;
create policy files_insert on storage.objects for insert to authenticated with check(bucket_id='flight-library' and public.account_active() and ((storage.foldername(name))[1]=auth.uid()::text or ((storage.foldername(name))[1]='shared' and public.account_role()='admin')));
commit;
