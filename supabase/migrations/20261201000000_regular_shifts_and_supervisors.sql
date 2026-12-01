-- ============================================================
-- Regular shifts and student supervisors.
--
-- • employees.regular_hours: a person's fixed weekly shift (e.g. staff
--   Mon–Fri 08:00–16:30). Auto-Schedule puts their tasks inside it and fills
--   the rest with off-desk work, so they get their contracted hours.
-- • A "supervisor" role that manages student workers only: sees every shift
--   and the students' records, assigns and removes students, and decides
--   students' time off and give-away requests. The database enforces that a
--   supervisor's shift edits only add or remove students.
-- ============================================================

alter table public.employees add column regular_hours jsonb not null default '{}'::jsonb;

alter table public.user_profiles drop constraint user_profiles_role_check;
alter table public.user_profiles add constraint user_profiles_role_check
  check (role in ('admin', 'supervisor', 'staff'));

-- ── Helpers ──────────────────────────────────────────────────────────────────

create or replace function private.is_org_supervisor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_profiles
    where user_id = (select auth.uid()) and role = 'supervisor'
  );
$$;

-- A student worker: their worker type is named "Student" (any capitalization).
create or replace function private.is_student(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    join public.worker_types w on w.id = e.worker_type_id
    where e.id = p_employee and lower(w.name) like 'student%'
  );
$$;

revoke execute on function private.is_org_supervisor() from public, anon;
revoke execute on function private.is_student(uuid) from public, anon;
grant  execute on function private.is_org_supervisor() to authenticated;
grant  execute on function private.is_student(uuid) to authenticated;

-- ── Policies ─────────────────────────────────────────────────────────────────

-- Every shift (drafts included), so they can see coverage and conflicts.
create policy "supervisors read" on public.shifts
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor()));
create policy "supervisors assign students" on public.shifts
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor()))
  with check (org_id = (select private.current_org_id()));

create policy "supervisors read students" on public.employees
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor())
         and private.is_student(id));

create policy "supervisors read rules" on public.scheduling_rules
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor()));

create policy "supervisors read student overrides" on public.availability_overrides
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor())
         and private.is_student(employee_id));

create policy "supervisors read student time off" on public.time_off_requests
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor())
         and private.is_student(employee_id));
create policy "supervisors add student time off" on public.time_off_requests
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_org_supervisor())
              and private.is_student(employee_id));
create policy "supervisors decide student time off" on public.time_off_requests
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor())
         and private.is_student(employee_id))
  with check (org_id = (select private.current_org_id()) and private.is_student(employee_id));

create policy "supervisors manage student requests" on public.shift_requests
  for all to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_org_supervisor())
         and private.is_student(employee_id))
  with check (org_id = (select private.current_org_id()) and private.is_student(employee_id));

-- ── A supervisor's shift edits may only add or remove students ──────────────

create or replace function private.check_supervisor_shift_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changed uuid[];
  v_keep text[] := array['assigned_employee_ids', 'assigned_employee_names', 'is_open', 'status', 'updated_at'];
begin
  if (select auth.uid()) is null or private.is_org_admin() or not private.is_org_supervisor() then
    return new;
  end if;
  if (to_jsonb(new) - v_keep) is distinct from (to_jsonb(old) - v_keep) then
    raise exception 'Supervisors can only assign or remove student workers' using errcode = '42501';
  end if;
  select coalesce(array_agg(x), '{}') into v_changed from (
    (select unnest(new.assigned_employee_ids) except select unnest(old.assigned_employee_ids))
    union
    (select unnest(old.assigned_employee_ids) except select unnest(new.assigned_employee_ids))
  ) d(x);
  if exists (select 1 from unnest(v_changed) c where not private.is_student(c)) then
    raise exception 'Supervisors can only assign or remove student workers' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger check_supervisor_shift_edit
  before update on public.shifts
  for each row execute function private.check_supervisor_shift_edit();

-- ── Supervisors hear about students' requests ───────────────────────────────

create or replace function private.notify_supervisors_of_student_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'pending' or new.employee_id is null or not private.is_student(new.employee_id) then
    return new;
  end if;
  insert into public.notifications (org_id, user_id, type, title, body, link)
  select new.org_id, up.user_id,
         case when tg_table_name = 'time_off_requests' then 'time_off_requested' else 'shift_drop_requested' end,
         case when tg_table_name = 'time_off_requests' then 'Student time-off request' else 'Student give-away request' end,
         new.employee_name,
         case when tg_table_name = 'time_off_requests' then '/time-off' else '/time-off?tab=shifts' end
  from public.user_profiles up
  where up.org_id = new.org_id and up.role = 'supervisor'
    and up.user_id is distinct from (select auth.uid());
  return new;
end;
$$;

create trigger notify_supervisors_time_off
  after insert on public.time_off_requests
  for each row execute function private.notify_supervisors_of_student_request();
create trigger notify_supervisors_give_away
  after insert on public.shift_requests
  for each row execute function private.notify_supervisors_of_student_request();

revoke execute on all functions in schema private from public, anon;
