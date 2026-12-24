-- =====================================================================
-- TESTS. Run after 1_setup.sql: paste all of this in the SQL Editor > Run.
-- Every line should say PASS. It uses made-up people and removes them at
-- the end (rollback), so nothing stays in the database.
-- =====================================================================
begin;

create temp table results (
    id integer generated always as identity, result text, test text, details text
) on commit drop;

create function pg_temp.person(code text) returns uuid language sql as $$
    select id from public.profiles where employee_code = 'ZZTEST-' || code
$$;

-- Makes an account the way registration does.
create function pg_temp.register(code text, requested text default null) returns void
language sql as $$
    insert into auth.users (id, aud, role, email, raw_user_meta_data)
    values (gen_random_uuid(), 'authenticated', 'authenticated',
        'zztest-' || lower(code) || '@example.com',
        jsonb_strip_nulls(jsonb_build_object('name', 'Test ' || code,
            'employee_code', 'ZZTEST-' || code, 'post', 'Tester', 'site', 'Test site',
            'contact', '9000000000', 'requested_role', requested)))
$$;

-- Runs a command as one person, with the website's own rights (null = not
-- logged in). Gives back the first value, or 'ERROR: ...'.
create function pg_temp.run_as(who uuid, command text) returns text language plpgsql as $$
declare
    before text := current_user;
    answer text := 'done';
begin
    perform set_config('request.jwt.claims', json_strip_nulls(json_build_object(
        'sub', who, 'role', case when who is null then 'anon' else 'authenticated' end))::text, true);
    perform set_config('role', case when who is null then 'anon' else 'authenticated' end, true);
    begin
        if command ilike 'select%' then execute command into answer;
        else execute command;
        end if;
    exception when others then answer := 'ERROR: ' || sqlerrm;
    end;
    perform set_config('role', before, true);
    perform set_config('request.jwt.claims', '', true);
    return coalesce(answer, 'nothing');
end $$;

-- "expected" is a LIKE pattern, so % means "anything".
create function pg_temp.expect(test text, answer text, expected text) returns void
language sql as $$
    insert into results (result, test, details)
    select case when ok then 'PASS' else 'FAIL' end, test,
           case when ok then '' else 'expected ' || expected || ', got ' || coalesce(answer, 'nothing') end
    from (select coalesce(answer like expected, false) as ok) x
$$;

create function pg_temp.account(code text) returns text language sql as $$
    select role || '/' || status || '/' || requested_role
    from public.profiles where id = pg_temp.person(code)
$$;

create function pg_temp.apply(code text, first date, last date, reason text default 'Test reason')
returns text language sql as $$
    select pg_temp.run_as(pg_temp.person(code), format(
        'insert into public.leave_requests (leave_type, start_date, end_date, reason)
         values (''Casual Leave(CL)'', %L, %L, %L)', first, last, reason))
$$;

create function pg_temp.decide(by_code text, of_code text, first date, decision text, note text default '')
returns text language sql as $$
    select pg_temp.run_as(pg_temp.person(by_code), format(
        'select ''done'' || public.review_leave(%s, %L, %L)::text',
        (select id from public.leave_requests
         where user_id = pg_temp.person(of_code) and start_date = first), decision, note))
$$;

create function pg_temp.leave(of_code text, first date) returns text language sql as $$
    select status || '/' || reviewed_by_name from public.leave_requests
    where user_id = pg_temp.person(of_code) and start_date = first
$$;

do $$
declare
    y     int := extract(year from now() at time zone 'Asia/Kolkata');
    d     date := make_date(y, 6, 1);
    code  text;
    cmd   text;
    n     int := 0;
    denied text := 'ERROR: permission denied%';
    only_head text := 'ERROR: Only the Head Manager can do this.';
    not_allowed text := 'ERROR: You are not allowed to decide this request.';
begin
    update public.settings set managers_can_approve = true;

    -- ---------- Registration ----------
    perform pg_temp.register('EMP1', 'employee');
    perform pg_temp.register('EMP2');
    perform pg_temp.register('WAIT1', 'manager');
    perform pg_temp.register('WAIT2', 'manager');
    perform pg_temp.register('WAIT3', 'manager');
    perform pg_temp.register('WAIT4', 'manager');
    perform pg_temp.register('FAKE1', 'admin');
    perform pg_temp.register('FAKE2', 'boss');
    perform pg_temp.register('MGR1');
    perform pg_temp.register('MGR2');
    perform pg_temp.register('HEAD');
    -- Same change as 2_make_head_manager.sql.
    update public.profiles set role = 'admin', status = 'active' where id = pg_temp.person('HEAD');

    perform pg_temp.expect('Register as Employee: active employee', pg_temp.account('EMP1'), 'employee/active/employee');
    perform pg_temp.expect('Register with no choice: active employee', pg_temp.account('EMP2'), 'employee/active/employee');
    perform pg_temp.expect('Register as Manager: only waiting', pg_temp.account('WAIT1'), 'employee/waiting/manager');
    perform pg_temp.expect('Register as admin: becomes employee', pg_temp.account('FAKE1'), 'employee/active/employee');
    perform pg_temp.expect('Register with a made-up role: becomes employee', pg_temp.account('FAKE2'), 'employee/active/employee');
    begin
        perform pg_temp.register('emp1');
        perform pg_temp.expect('Used ID is refused', 'accepted', 'refused');
    exception when unique_violation then
        perform pg_temp.expect('Used ID is refused, even in small letters', 'refused', 'refused');
    end;

    -- ---------- Only the Head Manager manages people ----------
    foreach code in array array['EMP1', 'WAIT1'] loop
        foreach cmd in array array[
            format('select public.make_manager(%L)', pg_temp.person('EMP2')),
            format('select public.set_person_active(%L, false)', pg_temp.person('EMP2')),
            format('select public.decide_manager_request(%L, ''accept_manager'')', pg_temp.person('WAIT1')),
            format('select public.decide_manager_request(%L, ''refuse'')', pg_temp.person('WAIT2')),
            format('select public.delete_person(%L)', pg_temp.person('EMP2'))
        ] loop
            perform pg_temp.expect(code || ' cannot use ' || substring(cmd from 'public\.(\w+)'),
                pg_temp.run_as(pg_temp.person(code), cmd), only_head);
        end loop;
    end loop;

    perform pg_temp.run_as(pg_temp.person('HEAD'), format('select public.make_manager(%L)', pg_temp.person('MGR1')));
    perform pg_temp.run_as(pg_temp.person('HEAD'), format('select public.make_manager(%L)', pg_temp.person('MGR2')));
    perform pg_temp.expect('Head Manager can create a manager', pg_temp.account('MGR1'), 'manager/active/%');

    foreach cmd in array array[
        format('select public.make_manager(%L)', pg_temp.person('EMP2')),
        format('select public.set_person_active(%L, false)', pg_temp.person('EMP2')),
        format('select public.decide_manager_request(%L, ''accept_manager'')', pg_temp.person('WAIT1')),
        format('select public.decide_manager_request(%L, ''refuse'')', pg_temp.person('WAIT2')),
        format('select public.delete_person(%L)', pg_temp.person('EMP2'))
    ] loop
        perform pg_temp.expect('Manager cannot use ' || substring(cmd from 'public\.(\w+)'),
            pg_temp.run_as(pg_temp.person('MGR1'), cmd), only_head);
        perform pg_temp.expect('Not logged in: cannot use ' || substring(cmd from 'public\.(\w+)'),
            pg_temp.run_as(null, cmd), denied);
    end loop;

    -- ---------- Applying for leave ----------
    perform pg_temp.expect('Employee can apply', pg_temp.apply('EMP1', d, d + 2), 'done');
    perform pg_temp.expect('Manager can apply', pg_temp.apply('MGR1', d, d + 2), 'done');
    perform pg_temp.expect('Another manager can apply', pg_temp.apply('MGR2', d, d + 2), 'done');
    perform pg_temp.expect('Head Manager does not apply', pg_temp.apply('HEAD', d, d), 'ERROR: %row-level security%');
    perform pg_temp.expect('Overlapping dates are refused', pg_temp.apply('EMP1', d + 2, d + 3), 'ERROR: %leave_no_overlap%');
    perform pg_temp.expect('End before start is refused', pg_temp.apply('EMP1', d + 20, d + 19), 'ERROR: %');
    perform pg_temp.expect('Empty reason is refused', pg_temp.apply('EMP1', d + 20, d + 20, '  '), 'ERROR: %reason%');
    foreach cmd in array array['status', 'days', 'user_id', 'reviewed_by_name'] loop
        perform pg_temp.expect('Employee cannot send own ' || cmd,
            pg_temp.run_as(pg_temp.person('EMP1'), format(
                'insert into public.leave_requests (leave_type, start_date, end_date, reason, %I)
                 values (''Casual Leave(CL)'', %L, %L, ''x'', %L)', cmd, d + 30, d + 30,
                case cmd when 'days' then '1' when 'user_id' then pg_temp.person('EMP2')::text
                         else 'Approved' end)),
            case cmd when 'days' then 'ERROR: cannot insert%' else denied end);
    end loop;

    -- ---------- Direct changes are not possible ----------
    foreach code in array array['EMP1', 'MGR1', 'HEAD'] loop
        foreach cmd in array array[
            'update public.profiles set role = ''admin''',
            'update public.profiles set status = ''active''',
            'delete from public.profiles',
            'update public.leave_requests set status = ''Approved''',
            'delete from public.leave_requests',
            'update public.settings set managers_can_approve = true',
            'select reviewed_by::text from public.leave_requests'
        ] loop
            perform pg_temp.expect(code || ' cannot run: ' || cmd,
                pg_temp.run_as(pg_temp.person(code), cmd), denied);
        end loop;
    end loop;

    -- ---------- Who sees what ----------
    perform pg_temp.expect('Employee sees only own profile',
        pg_temp.run_as(pg_temp.person('EMP1'), 'select string_agg(employee_code, '','') from public.profiles'), 'ZZTEST-EMP1');
    perform pg_temp.expect('Employee sees only own leave',
        pg_temp.run_as(pg_temp.person('EMP1'), format('select bool_and(user_id = %L)::text from public.leave_requests', pg_temp.person('EMP1'))), 'true');
    foreach code in array array['EMP1', 'MGR1', 'WAIT1'] loop
        perform pg_temp.expect(code || ' cannot see the Head Manager in profiles',
            pg_temp.run_as(pg_temp.person(code), 'select count(*)::text from public.profiles where role = ''admin'''), '0');
        perform pg_temp.expect(code || ' cannot see the Head Manager in people_summary',
            pg_temp.run_as(pg_temp.person(code), 'select count(*)::text from public.people_summary where role = ''admin'''), '0');
    end loop;
    perform pg_temp.expect('Manager sees employees'' leave',
        pg_temp.run_as(pg_temp.person('MGR1'), format('select count(*)::text from public.leave_requests where user_id = %L', pg_temp.person('EMP1'))), '1');
    perform pg_temp.expect('Manager cannot see another manager''s leave',
        pg_temp.run_as(pg_temp.person('MGR1'), format('select count(*)::text from public.leave_requests where user_id = %L', pg_temp.person('MGR2'))), '0');
    perform pg_temp.expect('Manager cannot see another manager''s profile',
        pg_temp.run_as(pg_temp.person('MGR1'), format('select count(*)::text from public.profiles where id = %L', pg_temp.person('MGR2'))), '0');
    perform pg_temp.expect('Manager sees active employees'' profiles',
        pg_temp.run_as(pg_temp.person('MGR1'), format('select count(*)::text from public.profiles where id = %L', pg_temp.person('EMP1'))), '1');
    foreach cmd in array array['profiles', 'people_summary'] loop
        perform pg_temp.expect('Manager cannot see waiting people in ' || cmd,
            pg_temp.run_as(pg_temp.person('MGR1'), format('select count(*)::text from public.%I where status = ''waiting''', cmd)), '0');
        perform pg_temp.expect('Head Manager sees waiting people in ' || cmd,
            pg_temp.run_as(pg_temp.person('HEAD'), format('select count(*)::text from public.%I where id = %L', cmd, pg_temp.person('WAIT1'))), '1');
    end loop;
    perform pg_temp.expect('Head Manager sees all three test requests',
        pg_temp.run_as(pg_temp.person('HEAD'), format('select count(*)::text from public.leave_requests where user_id in (%L, %L, %L)',
            pg_temp.person('EMP1'), pg_temp.person('MGR1'), pg_temp.person('MGR2'))), '3');

    perform pg_temp.expect('Waiting person sees only own profile',
        pg_temp.run_as(pg_temp.person('WAIT1'), 'select string_agg(employee_code, '','') from public.profiles'), 'ZZTEST-WAIT1');
    perform pg_temp.expect('Waiting person sees no leave',
        pg_temp.run_as(pg_temp.person('WAIT1'), 'select count(*)::text from public.leave_requests'), '0');
    perform pg_temp.expect('Waiting person cannot apply', pg_temp.apply('WAIT1', d, d), 'ERROR: %row-level security%');
    perform pg_temp.expect('Waiting person cannot decide leave',
        pg_temp.decide('WAIT1', 'EMP1', d, 'Approved'), not_allowed);

    foreach cmd in array array['profiles', 'leave_requests', 'settings', 'people_summary', 'leave_stats'] loop
        perform pg_temp.expect('Not logged in: cannot read ' || cmd,
            pg_temp.run_as(null, 'select count(*)::text from public.' || cmd), denied);
    end loop;
    perform pg_temp.expect('Not logged in: cannot decide leave', pg_temp.decide(null, 'EMP1', d, 'Approved'), denied);
    perform pg_temp.expect('Not logged in: ping works', pg_temp.run_as(null, 'select public.ping()'), '1');

    -- ---------- Deciding leave ----------
    perform pg_temp.expect('Employee cannot decide own leave', pg_temp.decide('EMP1', 'EMP1', d, 'Approved'), not_allowed);
    perform pg_temp.expect('Employee cannot decide another''s leave', pg_temp.decide('EMP2', 'EMP1', d, 'Approved'), not_allowed);
    perform pg_temp.expect('MANAGER CANNOT DECIDE OWN LEAVE', pg_temp.decide('MGR1', 'MGR1', d, 'Approved'), not_allowed);
    perform pg_temp.expect('MANAGER CANNOT DECIDE ANOTHER MANAGER''S LEAVE', pg_temp.decide('MGR1', 'MGR2', d, 'Approved'), not_allowed);
    perform pg_temp.expect('Rejecting without a reason fails', pg_temp.decide('MGR1', 'EMP1', d, 'Rejected', ' '), 'ERROR: Please give a reason for rejecting.');
    perform pg_temp.expect('A made-up decision fails', pg_temp.decide('MGR1', 'EMP1', d, 'Maybe'), 'ERROR: Decision must be%');
    perform pg_temp.expect('Failed tries changed nothing',
        pg_temp.leave('EMP1', d) || pg_temp.leave('MGR1', d) || pg_temp.leave('MGR2', d), 'Pending/Pending/Pending/');

    update public.settings set managers_can_approve = false;
    perform pg_temp.expect('Setting off: manager cannot decide', pg_temp.decide('MGR1', 'EMP1', d, 'Approved'), not_allowed);
    update public.settings set managers_can_approve = true;

    perform pg_temp.decide('MGR1', 'EMP1', d, 'Approved');
    perform pg_temp.expect('Manager can decide an employee''s leave', pg_temp.leave('EMP1', d), 'Approved/Test MGR1');
    perform pg_temp.expect('Deciding twice fails', pg_temp.decide('HEAD', 'EMP1', d, 'Rejected', 'x'), 'ERROR: This request has already been decided.');
    perform pg_temp.decide('HEAD', 'MGR1', d, 'Approved');
    perform pg_temp.expect('HEAD MANAGER CAN DECIDE A MANAGER''S LEAVE (name hidden)', pg_temp.leave('MGR1', d), 'Approved/Head Manager');
    perform pg_temp.decide('HEAD', 'MGR2', d, 'Rejected', 'Test');
    perform pg_temp.expect('Head Manager can reject with a reason', pg_temp.leave('MGR2', d), 'Rejected/Head Manager');
    perform pg_temp.expect('Can apply again after a rejection', pg_temp.apply('MGR2', d, d), 'done');

    -- ---------- Manager requests ----------
    cmd := 'select public.decide_manager_request(%L, %L)';
    perform pg_temp.expect('Block does not work on a waiting person', pg_temp.run_as(pg_temp.person('HEAD'),
        format('select public.set_person_active(%L, true)', pg_temp.person('WAIT1'))), 'ERROR: Person not found.');
    perform pg_temp.expect('A made-up answer fails',
        pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person('WAIT1'), 'admin')), 'ERROR: Please choose%');
    perform pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person('WAIT1'), 'accept_manager'));
    perform pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person('WAIT2'), 'accept_employee'));
    perform pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person('WAIT3'), 'refuse'));
    perform pg_temp.expect('Accept as Manager', pg_temp.account('WAIT1'), 'manager/active/manager');
    perform pg_temp.expect('Accept as Employee', pg_temp.account('WAIT2'), 'employee/active/manager');
    perform pg_temp.expect('Refuse', pg_temp.account('WAIT3'), 'employee/blocked/manager');
    perform pg_temp.expect('Answering twice fails',
        pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person('WAIT1'), 'refuse')), 'ERROR: This request has already been decided.');

    -- ---------- Counts ----------
    -- Two leaves cross 31 December. Only the days inside this year count for this year.
    perform pg_temp.apply('EMP2', make_date(y - 1, 12, 31), make_date(y, 1, 3));   -- 4 days, 3 this year
    perform pg_temp.apply('EMP2', make_date(y, 12, 30), make_date(y + 1, 1, 3));   -- 5 days, 2 this year
    perform pg_temp.apply('EMP2', d, d + 1);
    perform pg_temp.apply('EMP2', d + 10, d + 10);
    perform pg_temp.decide('MGR1', 'EMP2', make_date(y - 1, 12, 31), 'Approved');
    perform pg_temp.decide('MGR1', 'EMP2', make_date(y, 12, 30), 'Approved');
    perform pg_temp.decide('MGR1', 'EMP2', d, 'Rejected', 'Test');
    perform pg_temp.expect('Counts per person, with leave across 31 December',
        pg_temp.run_as(pg_temp.person('HEAD'), format(
            'select concat_ws('' '', requested, granted, rejected, waiting, days_this_year, days_taken)
             from public.people_summary where id = %L', pg_temp.person('EMP2'))), '4 2 1 1 5 9');
    perform pg_temp.expect('Dashboard totals',
        pg_temp.run_as(pg_temp.person('EMP2'),
            'select concat_ws('' '', total, pending, approved, rejected, approved_days) from public.leave_stats'), '4 1 2 1 9');

    -- ---------- Blocking ----------
    cmd := format('select public.set_person_active(%L, ', pg_temp.person('EMP1'));
    perform pg_temp.run_as(pg_temp.person('HEAD'), cmd || 'false)');
    perform pg_temp.expect('Head Manager can block', pg_temp.account('EMP1'), 'employee/blocked/%');
    perform pg_temp.expect('Blocked person sees no leave, not even own',
        pg_temp.run_as(pg_temp.person('EMP1'), 'select count(*)::text from public.leave_requests'), '0');
    perform pg_temp.expect('Blocked person cannot apply', pg_temp.apply('EMP1', d + 50, d + 50), 'ERROR: %row-level security%');
    perform pg_temp.run_as(pg_temp.person('HEAD'), cmd || 'true)');
    perform pg_temp.expect('Head Manager can unblock', pg_temp.account('EMP1'), 'employee/active/%');
    perform pg_temp.expect('Head Manager cannot block himself', pg_temp.run_as(pg_temp.person('HEAD'),
        format('select public.set_person_active(%L, false)', pg_temp.person('HEAD'))), 'ERROR: Person not found.');

    -- ---------- Deleting ----------
    -- WAIT4 is still waiting. EMP2 and MGR1 have leave. FAKE1, FAKE2 and WAIT1 have none.
    cmd := 'select public.delete_person(%L)';
    foreach code in array array['HEAD', 'WAIT4'] loop
        perform pg_temp.expect(code || ' cannot be deleted',
            pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person(code))), 'ERROR: Person not found.');
        perform pg_temp.expect(code || ' is still there', (pg_temp.person(code) is not null)::text, 'true');
    end loop;
    foreach code in array array['EMP2', 'MGR1'] loop
        n := (select count(*) from public.leave_requests where user_id = pg_temp.person(code));
        perform pg_temp.expect(code || ' has leave: cannot be deleted',
            pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person(code))),
            'ERROR: This person has leave records, so they cannot be deleted. Use Block instead.');
        perform pg_temp.expect(code || ' has leave: login and leave are still there',
            (select count(*) from auth.users where id = pg_temp.person(code)) || ' ' ||
            (select count(*) from public.leave_requests where user_id = pg_temp.person(code)), '1 ' || n);
    end loop;
    perform pg_temp.run_as(pg_temp.person('HEAD'), format('select public.set_person_active(%L, false)', pg_temp.person('FAKE2')));
    foreach code in array array['FAKE1', 'FAKE2', 'WAIT1'] loop  -- employee, blocked employee, manager
        n := (select count(*) from auth.users);
        perform pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, pg_temp.person(code)));
        perform pg_temp.expect('Head Manager can delete ' || code || ', and only that login',
            (n - (select count(*) from auth.users)) || ' ' ||
            (select count(*) from auth.users where email = 'zztest-' || lower(code) || '@example.com') || ' ' ||
            (select count(*) from public.profiles where employee_code = 'ZZTEST-' || code), '1 0 0');
    end loop;
    perform pg_temp.expect('Deleting someone who does not exist',
        pg_temp.run_as(pg_temp.person('HEAD'), format(cmd, gen_random_uuid())), 'ERROR: Person not found.');
end $$;

-- Any FAIL is shown first.
select result, test, details from results order by result, id;

rollback;
