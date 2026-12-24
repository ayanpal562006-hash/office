-- =====================================================================
-- JANAKINFRA LEAVE PORTAL: DATABASE SETUP
-- Supabase dashboard > SQL Editor > New query > paste all of this > Run.
-- Run it once, on a new project.
-- =====================================================================
begin;
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

-- ---------- 1. TABLES ------------------------------------------------

-- One row of company rules.
create table public.settings (
    id boolean primary key default true check (id),
    -- true : managers can also approve EMPLOYEE leave (never their own).
    -- false: only the Head Manager approves leave.
    managers_can_approve boolean not null default true
);
insert into public.settings default values;

-- Everyone who has an account. Passwords are NOT here: Supabase keeps
-- them scrambled in its own private area.
create table public.profiles (
    id            uuid primary key references auth.users (id) on delete cascade,
    employee_code text not null check (btrim(employee_code) <> ''),
    name          text not null check (btrim(name) <> ''),
    email         text not null,
    post          text not null default '',
    site          text not null default '',
    contact       text not null default '' check (contact ~ '^([0-9]{10,15})?$'),
    role          text not null default 'employee'
                  check (role in ('employee', 'manager', 'admin')),
    -- What they chose at registration. It gives no rights: only "role" does.
    requested_role text not null default 'employee'
                  check (requested_role in ('employee', 'manager')),
    -- waiting: asked to be a manager, and the Head Manager has not decided yet.
    status        text not null default 'active'
                  check (status in ('active', 'waiting', 'blocked')),
    created_at    timestamptz not null default now()
);
create unique index profiles_employee_code_key on public.profiles (lower(employee_code));

create table public.leave_requests (
    id               bigint generated always as identity primary key,
    user_id          uuid not null default auth.uid()
                     references public.profiles (id) on delete restrict,
    leave_type       text not null check (leave_type in (
                         'Paid Leave(PL)', 'Casual Leave(CL)', 'Sick Leave(SL)',
                         'Earned Leave(EL)', 'Personal Leave(PL)', 'Emergency Leave(EL)')),
    start_date       date not null,
    end_date         date not null,
    -- The database counts the days itself, so nobody can send a false number.
    days             integer generated always as (end_date - start_date + 1) stored,
    reason           text not null check (btrim(reason) <> '' and length(reason) <= 1000),
    status           text not null default 'Pending'
                     check (status in ('Pending', 'Approved', 'Rejected')),
    review_note      text not null default '',
    reviewed_by      uuid references public.profiles (id) on delete set null,
    reviewed_by_name text not null default '',
    reviewed_at      timestamptz,
    created_at       timestamptz not null default now(),
    constraint leave_dates_in_order check (end_date >= start_date),
    -- Nobody can hold two pending/approved leaves on the same day.
    constraint leave_no_overlap exclude using gist (
        user_id with =, daterange(start_date, end_date, '[]') with &&
    ) where (status in ('Pending', 'Approved'))
);

-- ---------- 2. HELPERS (private, not reachable from the website) ------

create schema if not exists private;

-- Role of the person who is logged in. Waiting and blocked people get no role at all.
create function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
    select role from public.profiles where id = auth.uid() and status = 'active'
$$;

create function private.role_of(person uuid) returns text
language sql stable security definer set search_path = '' as $$
    select role from public.profiles where id = person
$$;

-- When an account is created, save the registration details.
-- The role is ALWAYS 'employee', whatever the browser sends. Asking to be a
-- manager only makes the account wait for the Head Manager.
create function private.on_new_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    d jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
    wants_manager boolean := coalesce(d ->> 'requested_role' = 'manager', false);
begin
    insert into public.profiles
        (id, employee_code, name, email, post, site, contact, requested_role, status)
    values (
        new.id,
        coalesce(nullif(btrim(d ->> 'employee_code'), ''), 'USER-' || left(new.id::text, 8)),
        coalesce(nullif(btrim(d ->> 'name'), ''), 'New user'),
        lower(new.email),
        coalesce(btrim(d ->> 'post'), ''),
        coalesce(btrim(d ->> 'site'), ''),
        coalesce(btrim(d ->> 'contact'), ''),
        case when wants_manager then 'manager' else 'employee' end,
        case when wants_manager then 'waiting' else 'active' end
    );
    return new;
end $$;

create trigger save_new_account after insert on auth.users
    for each row execute function private.on_new_account();

-- ---------- 3. ACTIONS THE WEBSITE CAN ASK FOR -----------------------

create function public.review_leave(leave_id bigint, decision text, note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
    me    text := private.my_role();
    owner uuid;
begin
    if decision is null or decision not in ('Approved', 'Rejected') then
        raise exception 'Decision must be Approved or Rejected.';
    end if;
    select user_id into owner from public.leave_requests where id = leave_id;
    if me = 'admin' and owner is distinct from auth.uid() then
        null;  -- the Head Manager can decide every request
    elsif me = 'manager' and private.role_of(owner) = 'employee'
          and (select managers_can_approve from public.settings) then
        null;
    else
        raise exception 'You are not allowed to decide this request.';
    end if;
    if decision = 'Rejected' and btrim(coalesce(note, '')) = '' then
        raise exception 'Please give a reason for rejecting.';
    end if;

    update public.leave_requests set
        status = decision,
        review_note = left(btrim(coalesce(note, '')), 1000),
        reviewed_by = auth.uid(),
        -- The Head Manager's own name is never shown to others.
        reviewed_by_name = case when me = 'admin' then 'Head Manager'
            else (select name from public.profiles where id = auth.uid()) end,
        reviewed_at = now()
    where id = leave_id and status = 'Pending';
    if not found then
        raise exception 'This request has already been decided.';
    end if;
end $$;

create function public.set_person_active(person uuid, is_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if private.my_role() is distinct from 'admin' then
        raise exception 'Only the Head Manager can do this.';
    end if;
    update public.profiles set status = case when is_active then 'active' else 'blocked' end
    where id = person and role <> 'admin' and status <> 'waiting';
    if not found then raise exception 'Person not found.'; end if;
end $$;

create function public.delete_person(person uuid)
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

create function public.make_manager(person uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if private.my_role() is distinct from 'admin' then
        raise exception 'Only the Head Manager can do this.';
    end if;
    update public.profiles set role = 'manager', status = 'active'
    where id = person and role = 'employee' and status <> 'blocked';
    if not found then raise exception 'Person not found.'; end if;
end $$;

create function public.decide_manager_request(person uuid, decision text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if private.my_role() is distinct from 'admin' then
        raise exception 'Only the Head Manager can do this.';
    end if;
    if decision is null or decision not in ('accept_manager', 'accept_employee', 'refuse') then
        raise exception 'Please choose accept or refuse.';
    end if;
    update public.profiles set
        role   = case when decision = 'accept_manager' then 'manager' else 'employee' end,
        status = case when decision = 'refuse' then 'blocked' else 'active' end
    where id = person and status = 'waiting';
    if not found then raise exception 'This request has already been decided.'; end if;
end $$;

-- Used by the keep-awake job. Returns no data.
create function public.ping() returns integer
language sql stable set search_path = '' as $$ select 1 $$;

-- ---------- 4. COUNTS ------------------------------------------------
-- security_invoker: each person's counts include only rows they may see.

create view public.people_summary with (security_invoker = true) as
select p.id, p.employee_code, p.name, p.email, p.post, p.site, p.contact,
       p.role, p.status, p.created_at,
       count(l.id)                                        as requested,
       count(l.id) filter (where l.status = 'Approved')   as granted,
       count(l.id) filter (where l.status = 'Rejected')   as rejected,
       count(l.id) filter (where l.status = 'Pending')    as waiting,
       coalesce(sum(l.days) filter (where l.status = 'Approved'), 0) as days_taken,
       -- Leave that crosses 31 December is split between the two years.
       coalesce(sum(greatest(0, least(l.end_date, y.last) - greatest(l.start_date, y.first) + 1))
           filter (where l.status = 'Approved'), 0)       as days_this_year
from public.profiles p
left join public.leave_requests l on l.user_id = p.id
cross join (select date_trunc('year', now() at time zone 'Asia/Kolkata')::date as first,
                   (date_trunc('year', now() at time zone 'Asia/Kolkata')
                       + interval '1 year - 1 day')::date as last) y
group by p.id;

create view public.leave_stats with (security_invoker = true) as
select count(*)                                       as total,
       count(*) filter (where status = 'Pending')     as pending,
       count(*) filter (where status = 'Approved')    as approved,
       count(*) filter (where status = 'Rejected')    as rejected,
       coalesce(sum(days) filter (where status = 'Approved'), 0) as approved_days
from public.leave_requests;

-- ---------- 5. WHO CAN SEE AND DO WHAT -------------------------------

alter table public.settings       enable row level security;
alter table public.profiles       enable row level security;
alter table public.leave_requests enable row level security;

create policy "logged-in people read the rules" on public.settings
    for select to authenticated using ((select private.my_role()) is not null);

create policy "see own profile; Head Manager sees all; managers see employees"
    on public.profiles for select to authenticated using (
        id = (select auth.uid())
        or (select private.my_role()) = 'admin'
        or ((select private.my_role()) = 'manager' and role = 'employee' and status <> 'waiting'));

create policy "see own leave; Head Manager sees all; managers see employees"
    on public.leave_requests for select to authenticated using (
        (user_id = (select auth.uid()) and (select private.my_role()) is not null)
        or (select private.my_role()) = 'admin'
        or ((select private.my_role()) = 'manager' and private.role_of(user_id) = 'employee'));

create policy "employees and managers apply for themselves"
    on public.leave_requests for insert to authenticated with check (
        user_id = (select auth.uid())
        and (select private.my_role()) in ('employee', 'manager'));

-- Start from nothing, then allow only what is needed.
revoke all on public.settings, public.profiles, public.leave_requests,
              public.people_summary, public.leave_stats from public, anon, authenticated;
grant select on public.settings, public.profiles,
                public.people_summary, public.leave_stats to authenticated;
grant select (id, user_id, leave_type, start_date, end_date, days, reason, status,
              review_note, reviewed_by_name, reviewed_at, created_at)
    on public.leave_requests to authenticated;
-- Only these four can be sent. Status, days and owner are set by the database.
grant insert (leave_type, start_date, end_date, reason)
    on public.leave_requests to authenticated;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_role(), private.role_of(uuid) to authenticated;

revoke execute on function public.review_leave(bigint, text, text),
    public.set_person_active(uuid, boolean), public.make_manager(uuid),
    public.decide_manager_request(uuid, text), public.delete_person(uuid)
    from public, anon;
grant execute on function public.review_leave(bigint, text, text),
    public.set_person_active(uuid, boolean), public.make_manager(uuid),
    public.decide_manager_request(uuid, text), public.delete_person(uuid)
    to authenticated;
revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
commit;
