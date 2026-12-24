-- Run this AFTER creating the Head Manager's login in
-- Supabase dashboard > Authentication > Users > Add user.
--
-- 1. Change the email below to the one you used.
-- 2. Run it in the SQL Editor. It should show exactly one row.
-- 3. Do NOT save the real email in this file or upload it to GitHub.
update public.profiles
set role = 'admin', status = 'active', name = 'Head Manager', employee_code = 'HEAD-01', post = 'Head Manager'
where email = lower('CHANGE-THIS@example.com')
returning name, role, status;
