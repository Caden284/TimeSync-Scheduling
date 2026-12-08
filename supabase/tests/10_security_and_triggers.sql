-- ============================================================
-- Behavioural tests for RLS policies and triggers.
-- Run after 00_supabase_stub.sql and every migration. Any failed
-- expectation raises an exception (psql -v ON_ERROR_STOP=1 exits 3).
-- ============================================================
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;
-- Runs a statement that must be rejected.
create or replace function pg_temp.expect_error(stmt text, what text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok: % (%)', what, sqlerrm;
    return;
  end;
  raise exception 'FAILED: % — statement was allowed', what;
end $$;

insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'admin-a@test'),
  ('00000000-0000-0000-0000-00000000000b', 'admin-b@test'),
  ('00000000-0000-0000-0000-00000000000c', 'staff-a@test'),
  ('00000000-0000-0000-0000-00000000000d', 'supervisor-a@test');

-- ── Org A (admin A) and org B (admin B) ─────────────────────────────────────
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select bootstrap_organization('Org A');
select pg_temp.expect((select count(*) from scheduling_rules) = 5, 'new org gets 5 default rules');
select pg_temp.expect((select count(*) from worker_types) = 2, 'new org gets Staff and Student worker types');
select pg_temp.expect_error($$ select bootstrap_organization('Second') $$, 'cannot bootstrap twice');
insert into employees (org_id, first_name, last_name, worker_type_id)
  select org_id, 'Sam', 'Student', (select id from worker_types where name = 'Student')
  from user_profiles where user_id = auth.uid();
insert into task_types (org_id, name, allowed_worker_type_ids)
  select org_id, 'Shipping', array[(select id from worker_types where name = 'Staff')]
  from user_profiles where user_id = auth.uid();
select pg_temp.as_admin();

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select bootstrap_organization('Org B');
select pg_temp.expect((select count(*) from organizations) = 1, 'admin B sees only their org');
select pg_temp.expect((select count(*) from employees) = 0, 'admin B sees no Org A employees');
select pg_temp.expect((select count(*) from task_types) = 0, 'admin B sees no Org A task types');
select pg_temp.expect((select count(*) from worker_types) = 2, 'admin B sees only their own worker types');
select pg_temp.expect_error(format($$ insert into shifts (org_id, date, start_time, end_time) values (%L, '2026-10-26', '08:00', '09:00') $$,
  (select id from organizations o where o.name = 'Org A')), 'admin B cannot write into Org A');
select pg_temp.as_admin();
select pg_temp.expect((select count(*) from organizations where name = 'Org A') = 1, 'Org A still intact');

-- ── Staff in Org A ───────────────────────────────────────────────────────────
insert into user_profiles (user_id, org_id, role, email, employee_id)
  select '00000000-0000-0000-0000-00000000000c', o.id, 'staff', 'staff-a@test', e.id
  from organizations o join employees e on e.org_id = o.id where o.name = 'Org A';

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into shifts (org_id, title, date, start_time, end_time, assigned_employee_ids, assigned_employee_names)
  select org_id, 'Desk', '2026-10-27', '08:00', '12:00', array[(select id from employees limit 1)], array['Sam Student']
  from user_profiles where user_id = auth.uid();
select pg_temp.as_admin();

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from shifts) = 0, 'staff cannot see draft weeks');
select pg_temp.expect((select count(*) from employees) = 1, 'staff sees only their own employee row');
select pg_temp.expect((select count(*) from task_types) = 1, 'staff can read task types');
select pg_temp.expect_error($$ insert into task_types (org_id, name) select org_id, 'x' from user_profiles where user_id = auth.uid() $$, 'staff cannot create task types');
select pg_temp.expect_error($$ update user_profiles set role = 'admin' where user_id = auth.uid() returning 1/0 $$, 'staff cannot promote themselves');
select pg_temp.as_admin();
select pg_temp.expect((select role from user_profiles where email = 'staff-a@test') = 'staff', 'staff role unchanged');

-- ── Publishing and notifications ─────────────────────────────────────────────
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into schedules (org_id, week_start, week_end, status)
  select org_id, '2026-10-25', '2026-10-31', 'published' from user_profiles where user_id = auth.uid();
select pg_temp.as_admin();

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from shifts) = 1, 'staff sees published week');
select pg_temp.expect((select count(*) from notifications where type = 'schedule_published') = 1, 'staff notified on publish');
-- drop request: allowed for own published shift, not for someone else's
insert into shift_requests (org_id, shift_id, employee_id, employee_name)
  select s.org_id, s.id, s.assigned_employee_ids[1], 'Sam Student' from shifts s limit 1;
select pg_temp.expect_error($$ insert into shift_requests (org_id, shift_id, employee_id, employee_name)
  select s.org_id, s.id, s.assigned_employee_ids[1], 'Sam' from shifts s limit 1 $$, 'only one pending drop request per shift');
select pg_temp.expect_error($$ update shift_requests set status = 'approved' returning 1/0 $$, 'staff cannot approve their own request');
select pg_temp.expect_error($$ update notifications set title = 'x' $$, 'staff cannot edit notification text');
select pg_temp.expect_error($$ insert into notifications (org_id, user_id, type, title) select org_id, user_id, 't', 'spoof' from user_profiles where user_id = auth.uid() $$, 'staff cannot forge notifications');
select rotate_my_calendar_token();
select pg_temp.expect_error($$ insert into shift_requests (org_id, shift_id, employee_id, employee_name, kind, swap_shift_id, swap_employee_id)
  select s.org_id, s.id, s.assigned_employee_ids[1], 'Sam', 'swap', s.id, s.assigned_employee_ids[1] from shifts s limit 1 $$,
  'a swap needs a different shift and coworker');
select pg_temp.as_admin();

select pg_temp.expect((select count(*) from notifications n join auth.users u on u.id = n.user_id
  where u.email = 'admin-a@test' and n.type = 'shift_drop_requested') = 1, 'admin notified of drop request');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update shift_requests set status = 'approved', decided_at = now();
update shifts set assigned_employee_ids = '{}', assigned_employee_names = '{}';
select pg_temp.as_admin();
select pg_temp.expect((select count(*) from notifications n join auth.users u on u.id = n.user_id
  where u.email = 'staff-a@test' and n.type in ('shift_drop_approved', 'shift_removed')) = 2, 'staff notified of approval and removal');

-- ── Supervisors manage student workers only ─────────────────────────────────
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into employees (org_id, first_name, last_name, worker_type_id, regular_hours)
  select org_id, 'Pat', 'Staff', (select id from worker_types where name = 'Staff'),
         '{"mon": {"start": "08:00", "end": "16:30"}}'::jsonb
  from user_profiles where user_id = auth.uid();
insert into shifts (org_id, title, date, start_time, end_time)
  select org_id, 'Draft desk', '2026-11-09', '09:00', '10:00' from user_profiles where user_id = auth.uid();
insert into time_off_requests (org_id, employee_id, employee_name, leave_type, start_date, end_date, status)
  select org_id, (select id from employees where first_name = 'Pat'), 'Pat Staff', 'Vacation', '2026-11-10', '2026-11-10', 'pending'
  from user_profiles where user_id = auth.uid();
insert into time_off_requests (org_id, employee_id, employee_name, leave_type, start_date, end_date, status)
  select org_id, (select id from employees where first_name = 'Sam'), 'Sam Student', 'Personal', '2026-11-11', '2026-11-11', 'pending'
  from user_profiles where user_id = auth.uid();
select pg_temp.as_admin();
insert into user_profiles (user_id, org_id, role, email)
  select '00000000-0000-0000-0000-00000000000d', id, 'supervisor', 'supervisor-a@test' from organizations where name = 'Org A';

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect((select count(*) from shifts where title = 'Draft desk') = 1, 'supervisor sees draft shifts');
select pg_temp.expect((select count(*) from employees) = 1 and (select first_name from employees) = 'Sam', 'supervisor sees only student records');
select pg_temp.expect((select count(*) from time_off_requests) = 1, 'supervisor sees only student time off');
select pg_temp.expect((select count(*) from scheduling_rules) > 0, 'supervisor reads rules');
update shifts set assigned_employee_ids = array[(select id from employees where first_name = 'Sam')], assigned_employee_names = array['Sam Student']
  where title = 'Draft desk';
select pg_temp.expect((select cardinality(assigned_employee_ids) from shifts where title = 'Draft desk') = 1, 'supervisor assigns a student');
update time_off_requests set status = 'approved';
select pg_temp.expect((select status from time_off_requests) = 'approved', 'supervisor approves student time off');
select pg_temp.expect_error($$ update shifts set start_time = '07:00' where title = 'Draft desk' $$, 'supervisor cannot change shift times');
select pg_temp.expect_error($$ insert into shifts (org_id, date, start_time, end_time) select org_id, '2026-11-09', '08:00', '09:00' from user_profiles where user_id = auth.uid() $$, 'supervisor cannot create shifts');
select pg_temp.expect_error($$ update user_profiles set role = 'admin' where user_id = auth.uid() returning 1/0 $$, 'supervisor cannot promote themselves');
select pg_temp.as_admin();
-- A staff member can't be added by a supervisor (checked as the supervisor with
-- the staff id looked up by the test harness).
select set_config('test.pat', (select id::text from employees where first_name = 'Pat'), false);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect_error($$ update shifts set assigned_employee_ids = assigned_employee_ids || current_setting('test.pat')::uuid where title = 'Draft desk' $$,
  'supervisor cannot assign staff');
select pg_temp.as_admin();
select pg_temp.expect((select (regular_hours->'mon'->>'start') from employees where first_name = 'Pat') = '08:00', 'regular hours stored');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into time_off_requests (org_id, employee_id, employee_name, leave_type, start_date, end_date, status)
  select org_id, (select id from employees where first_name = 'Sam'), 'Sam Student', 'Personal', '2026-11-12', '2026-11-12', 'pending'
  from user_profiles where user_id = auth.uid();
insert into time_off_requests (org_id, employee_id, employee_name, leave_type, start_date, end_date, status)
  select org_id, (select id from employees where first_name = 'Pat'), 'Pat Staff', 'Personal', '2026-11-12', '2026-11-12', 'pending'
  from user_profiles where user_id = auth.uid();
select pg_temp.as_admin();
select pg_temp.expect((select count(*) from notifications n join auth.users u on u.id = n.user_id
  where u.email = 'supervisor-a@test' and n.type = 'time_off_requested') = 1, 'supervisor notified of student (not staff) time off');

-- ── Template shifts can't be generated twice ────────────────────────────────
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into seasons (org_id, name, season_type, start_date, end_date)
  select org_id, 'Fall', 'academic', '2026-08-15', '2026-12-15' from user_profiles where user_id = auth.uid();
insert into shift_templates (org_id, season_id, name, start_time, end_time, task_type_id)
  select org_id, (select id from seasons), 'Shipping', '09:00', '09:30', (select id from task_types) from user_profiles where user_id = auth.uid();
insert into shifts (org_id, template_id, date, start_time, end_time)
  select org_id, (select id from shift_templates), '2026-11-02', '09:00', '09:30' from user_profiles where user_id = auth.uid();
select pg_temp.expect_error($$ insert into shifts (org_id, template_id, date, start_time, end_time)
  select org_id, (select id from shift_templates), '2026-11-02', '09:00', '09:30' from user_profiles where user_id = auth.uid() $$,
  'template shift cannot be generated twice for a date');
select pg_temp.as_admin();

-- ── Undoing decisions, call-outs, season hours ──────────────────────────────
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update shifts set assigned_employee_ids = array[(select id from employees where first_name = 'Sam')], assigned_employee_names = array['Sam Student'] where title = 'Desk';
insert into shifts (org_id, title, date, start_time, end_time, assigned_employee_ids, assigned_employee_names)
  select org_id, 'Late desk', '2026-10-28', '16:00', '20:00', array[current_setting('test.pat')::uuid], array['Pat Staff']
  from user_profiles where user_id = auth.uid();
select pg_temp.as_admin();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into shift_requests (org_id, shift_id, employee_id, employee_name, kind, swap_shift_id, swap_employee_id)
  select s.org_id, s.id, s.assigned_employee_ids[1], 'Sam Student', 'swap', s2.id, s2.assigned_employee_ids[1]
  from shifts s, shifts s2 where s.title = 'Desk' and s2.title = 'Late desk';
select pg_temp.as_admin();
select pg_temp.expect((select count(*) from notifications n join auth.users u on u.id = n.user_id
  where u.email = 'admin-a@test' and n.type = 'shift_swap_requested') = 1, 'staff offers a swap; admin notified');
delete from shift_requests where kind = 'swap';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update shift_requests set status = 'pending', decided_at = null;
update time_off_requests set status = 'pending' where employee_name = 'Sam Student' and status = 'approved';
insert into time_off_requests (org_id, employee_id, employee_name, leave_type, start_date, end_date, start_time, end_time, status)
  select org_id, (select id from employees where first_name = 'Sam'), 'Sam Student', 'Sick Leave', '2026-11-13', '2026-11-13', '13:00', '17:00', 'approved'
  from user_profiles where user_id = auth.uid();
select pg_temp.expect_error($$ insert into time_off_requests (org_id, employee_name, leave_type, start_date, end_date, start_time, end_time)
  select org_id, 'X', 'Sick Leave', '2026-11-13', '2026-11-13', '17:00', '13:00' from user_profiles where user_id = auth.uid() $$,
  'call-out hours must end after they start');
select pg_temp.as_admin();
select pg_temp.expect((select count(*) from notifications n join auth.users u on u.id = n.user_id
  where u.email = 'staff-a@test' and n.type in ('shift_drop_reopened', 'time_off_reopened')) = 2, 'staff told when a decision is undone');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into employee_season_hours (org_id, employee_id, season_id, weekly_availability)
  select org_id, (select id from employees where first_name = 'Sam'), (select id from seasons limit 1), '{"mon": []}'::jsonb
  from user_profiles where user_id = auth.uid();
select pg_temp.expect((select count(*) from employee_season_hours) = 1, 'supervisor sets a student''s season hours');
select pg_temp.expect_error($$ insert into employee_season_hours (org_id, employee_id, season_id)
  select org_id, current_setting('test.pat')::uuid, (select id from seasons limit 1) from user_profiles where user_id = auth.uid() $$,
  'supervisor cannot set staff season hours');
select pg_temp.as_admin();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from employee_season_hours) = 1, 'staff reads own season hours');
select pg_temp.expect_error($$ update employee_season_hours set regular_hours = '{}' returning 1/0 $$, 'staff cannot change season hours');
select pg_temp.as_admin();

-- ── Deleting a worker type or employee cleans up id lists ───────────────────
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update task_types set allowed_employee_ids = array[(select id from employees where first_name = 'Sam')];
update shift_templates set preferred_employee_ids = array[(select id from employees where first_name = 'Sam')];
update scheduling_rules set scope_worker_types = array[(select id from worker_types where name = 'Staff')] where rule_type = 'MAX_HOURS_WEEK';
delete from worker_types where name = 'Staff';
select pg_temp.expect((select allowed_worker_type_ids from task_types where name = 'Shipping') = '{}', 'deleted worker type leaves task eligibility');
select pg_temp.expect((select scope_worker_types from scheduling_rules where rule_type = 'MAX_HOURS_WEEK') = '{}', 'deleted worker type leaves rule scope');
delete from employees where first_name = 'Sam';
select pg_temp.expect((select allowed_employee_ids from task_types where name = 'Shipping') = '{}', 'deleted employee leaves task eligibility');
select pg_temp.expect((select preferred_employee_ids from shift_templates limit 1) = '{}', 'deleted employee leaves usual-people list');
select pg_temp.as_admin();

-- ── Anonymous visitors ───────────────────────────────────────────────────────
set role anon;
select pg_temp.expect_error($$ select count(*) from shifts $$, 'anon cannot read shifts');
select pg_temp.expect_error($$ select private.current_org_id() $$, 'anon cannot call private helpers');
reset role;

\echo ALL DATABASE TESTS PASSED
