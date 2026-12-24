-- For a database made with an older 1_setup.sql. New projects do not need it.
-- SQL Editor > New query > paste all of this > Run once.
-- Managers can no longer read people who are still waiting for the Head Manager.
-- It changes one reading rule only. No data is changed or deleted.
alter policy "see own profile; Head Manager sees all; managers see employees"
    on public.profiles using (
        id = (select auth.uid())
        or (select private.my_role()) = 'admin'
        or ((select private.my_role()) = 'manager' and role = 'employee' and status <> 'waiting'));
