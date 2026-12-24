-- For a database made with an older 1_setup.sql. New projects do not need it.
-- SQL Editor > New query > paste all of this > Run once.
-- Adds the action behind the Head Manager's Delete button.
-- Running this file deletes nobody. No data is changed or deleted.
begin;
create or replace function public.delete_person(person uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if private.my_role() is distinct from 'admin' then
        raise exception 'Only the Head Manager can do this.';
    end if;
    -- The lock stops this person from applying for leave while we check.
    perform 1 from public.profiles
    where id = person and role <> 'admin' and status <> 'waiting' for update;
    if not found then raise exception 'Person not found.'; end if;
    if exists (select 1 from public.leave_requests where user_id = person) then
        raise exception 'This person has leave records, so they cannot be deleted. Use Block instead.';
    end if;
    delete from auth.users where id = person;  -- the profile goes with it
end $$;

revoke execute on function public.delete_person(uuid) from public, anon;
grant execute on function public.delete_person(uuid) to authenticated;
commit;
