-- 1. Register through the app. 2. Replace YOUR_LOGIN. 3. Run as project owner.
update public.profiles set role='admin',status='active',approved_at=now(),reason=''
where username='YOUR_LOGIN';
-- Further administrator assignments are made here by the Supabase project owner.
