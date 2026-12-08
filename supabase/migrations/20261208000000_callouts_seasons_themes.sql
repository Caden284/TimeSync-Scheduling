-- Call-outs, undoing decisions, per-season hours, event shifts, themes, and
-- one access policy per table and action (fewer policies to evaluate per row).

-- ── Legacy table ─────────────────────────────────────────────────────────────
-- Assignments live on shifts.assigned_employee_ids; nothing reads this table.
drop table if exists public.shift_assignments cascade;

-- ── Partial-day time off (e.g. out sick 1–5 pm) ──────────────────────────────
alter table public.time_off_requests
  add column start_time time,
  add column end_time   time,
  add constraint time_off_hours_check check (
    (start_time is null and end_time is null)
    or (start_time is not null and end_time is not null and end_time > start_time)
  );

-- ── Shift swaps ──────────────────────────────────────────────────────────────
-- A give-away request can instead offer a trade: the requester takes a
-- coworker's published shift and the coworker takes theirs. An admin (or a
-- supervisor, for students) approves it like a give-away.
alter table public.shift_requests
  add column kind text not null default 'drop' check (kind in ('drop', 'swap')),
  add column swap_shift_id uuid references public.shifts(id) on delete cascade,
  add column swap_employee_id uuid references public.employees(id) on delete cascade,
  add constraint shift_requests_swap_fields check (
    (kind = 'drop' and swap_shift_id is null and swap_employee_id is null)
    or (kind = 'swap' and swap_shift_id is not null and swap_employee_id is not null
        and swap_employee_id <> employee_id and swap_shift_id <> shift_id)
  );
create index shift_requests_swap_shift_idx on public.shift_requests(swap_shift_id);
create index shift_requests_swap_employee_idx on public.shift_requests(swap_employee_id);

-- ── Undoing an approval or denial tells the person ───────────────────────────
create or replace function private.on_time_off_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_range text := to_char(new.start_date, 'Mon FMDD')
    || case when new.end_date <> new.start_date then '–' || to_char(new.end_date, 'Mon FMDD') else '' end;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform private.notify_admins(new.org_id, 'time_off_requested', 'Time-off request',
      new.employee_name || ' · ' || new.leave_type || ' · ' || v_range, '/time-off');
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.employee_id is not null then
    if new.status in ('approved', 'denied') then
      perform private.notify_employee(new.org_id, new.employee_id, 'time_off_' || new.status,
        'Time off ' || new.status, new.leave_type || ' · ' || v_range, '/my-schedule');
    elsif new.status = 'pending' and old.status in ('approved', 'denied') then
      perform private.notify_employee(new.org_id, new.employee_id, 'time_off_reopened',
        'Time-off decision undone', new.leave_type || ' · ' || v_range || ' is pending again', '/my-schedule');
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.on_shift_request_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text;
  v_other text;
  v_swap boolean := new.kind = 'swap';
begin
  select private.shift_label(s.title, s.date, s.start_time, s.end_time) into v_label
  from public.shifts s where s.id = new.shift_id;
  if v_swap then
    select private.shift_label(s.title, s.date, s.start_time, s.end_time) into v_other
    from public.shifts s where s.id = new.swap_shift_id;
  end if;

  if tg_op = 'INSERT' and new.status = 'pending' then
    perform private.notify_admins(new.org_id,
      case when v_swap then 'shift_swap_requested' else 'shift_drop_requested' end,
      case when v_swap then 'Shift swap request' else 'Shift drop request' end,
      new.employee_name || ' · ' || coalesce(v_label, 'a shift')
        || case when v_swap then ' ⇄ ' || coalesce(v_other, 'a shift') else '' end,
      '/time-off?tab=shifts');
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status in ('approved', 'denied') then
      perform private.notify_employee(new.org_id, new.employee_id,
        case when v_swap then 'shift_swap_' else 'shift_drop_' end || new.status,
        case when v_swap then 'Swap request ' else 'Drop request ' end || new.status,
        coalesce(v_label, 'Your shift'), '/my-schedule');
      if v_swap and new.status = 'approved' then
        perform private.notify_employee(new.org_id, new.swap_employee_id, 'shift_swapped',
          'Your shift was swapped',
          'You now have ' || coalesce(v_label, 'a shift') || ' instead of ' || coalesce(v_other, 'yours'), '/my-schedule');
      end if;
    elsif new.status = 'pending' and old.status in ('approved', 'denied') then
      perform private.notify_employee(new.org_id, new.employee_id, 'shift_drop_reopened',
        'Decision undone', coalesce(v_label, 'Your shift') || ' is pending again', '/my-schedule');
      if v_swap and old.status = 'approved' then
        perform private.notify_employee(new.org_id, new.swap_employee_id, 'shift_drop_reopened',
          'Swap undone', 'You are back on ' || coalesce(v_other, 'your shift'), '/my-schedule');
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- ── Hours per season (e.g. intersession) ─────────────────────────────────────
-- Overrides an employee's weekly availability and regular shift for weeks that
-- fall in the season. Empty objects mean "use their normal hours".
create table public.employee_season_hours (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations(id) on delete cascade,
  employee_id          uuid not null references public.employees(id) on delete cascade,
  season_id            uuid not null references public.seasons(id) on delete cascade,
  weekly_availability  jsonb not null default '{}'::jsonb,
  regular_hours        jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (employee_id, season_id)
);
create index employee_season_hours_org_idx on public.employee_season_hours(org_id);
create index employee_season_hours_season_idx on public.employee_season_hours(season_id);

create trigger set_updated_at before update on public.employee_season_hours
  for each row execute function public.set_updated_at();

alter table public.employee_season_hours enable row level security;

create policy "read" on public.employee_season_hours
  for select to authenticated using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or employee_id = (select private.current_employee_id())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ));
create policy "manage insert" on public.employee_season_hours
  for insert to authenticated with check (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ));
create policy "manage update" on public.employee_season_hours
  for update to authenticated
  using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ))
  with check (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ));
create policy "manage delete" on public.employee_season_hours
  for delete to authenticated using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ));

grant select, insert, update, delete on public.employee_season_hours to authenticated;

-- ── Event shifts (once-a-year weeks and other rare runs) ─────────────────────
alter table public.shifts add column is_event boolean not null default false;

-- ── Theme ────────────────────────────────────────────────────────────────────
-- 'auto' follows the month; otherwise a theme id from the app.
alter table public.organizations add column theme text not null default 'auto';

-- ── One permissive policy per table and action ───────────────────────────────
-- Same access as before, combined with OR.

-- availability_overrides: read
drop policy "admins read" on public.availability_overrides;
drop policy "staff read own overrides" on public.availability_overrides;
drop policy "supervisors read student overrides" on public.availability_overrides;
create policy "read" on public.availability_overrides
  for select to authenticated using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or employee_id = (select private.current_employee_id())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ));

-- employees: read
drop policy "admins read" on public.employees;
drop policy "staff read own employee row" on public.employees;
drop policy "supervisors read students" on public.employees;
create policy "read" on public.employees
  for select to authenticated using (
    id = (select private.current_employee_id())
    or (org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(id))
    )));

-- scheduling_rules: read
drop policy "admins read" on public.scheduling_rules;
drop policy "supervisors read rules" on public.scheduling_rules;
create policy "read" on public.scheduling_rules
  for select to authenticated using (
    org_id = (select private.current_org_id())
    and ((select private.is_org_admin()) or (select private.is_org_supervisor())));

-- shifts: read, update (the supervisor trigger still limits what they change)
drop policy "admins read" on public.shifts;
drop policy "staff read published weeks" on public.shifts;
drop policy "supervisors read" on public.shifts;
create policy "read" on public.shifts
  for select to authenticated using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or (select private.is_org_supervisor())
      or exists (
        select 1 from public.schedules sc
        where sc.org_id = shifts.org_id and sc.status = 'published'
          and shifts.date between sc.week_start and sc.week_end)
    ));
drop policy "admins update" on public.shifts;
drop policy "supervisors assign students" on public.shifts;
create policy "update" on public.shifts
  for update to authenticated
  using (
    org_id = (select private.current_org_id())
    and ((select private.is_org_admin()) or (select private.is_org_supervisor())))
  with check (org_id = (select private.current_org_id()));

-- time_off_requests: read, insert, update
drop policy "admins read" on public.time_off_requests;
drop policy "staff read own time off" on public.time_off_requests;
drop policy "supervisors read student time off" on public.time_off_requests;
create policy "read" on public.time_off_requests
  for select to authenticated using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or employee_id = (select private.current_employee_id())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ));
drop policy "admins insert" on public.time_off_requests;
drop policy "staff request own time off" on public.time_off_requests;
drop policy "supervisors add student time off" on public.time_off_requests;
create policy "insert" on public.time_off_requests
  for insert to authenticated with check (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
      or (employee_id = (select private.current_employee_id()) and status = 'pending')
    ));
drop policy "admins update" on public.time_off_requests;
drop policy "supervisors decide student time off" on public.time_off_requests;
create policy "update" on public.time_off_requests
  for update to authenticated
  using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ))
  with check (
    org_id = (select private.current_org_id())
    and ((select private.is_org_admin()) or private.is_student(employee_id)));

-- shift_requests: one policy per action instead of two "for all" policies
drop policy "admins manage" on public.shift_requests;
drop policy "supervisors manage student requests" on public.shift_requests;
drop policy "staff request own" on public.shift_requests;
drop policy "staff read own" on public.shift_requests;
drop policy "staff cancel own" on public.shift_requests;
create policy "read" on public.shift_requests
  for select to authenticated using (
    employee_id = (select private.current_employee_id())
    or (org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    )));
create policy "insert" on public.shift_requests
  for insert to authenticated with check (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
      or (
        employee_id = (select private.current_employee_id()) and status = 'pending'
        and exists (
          select 1 from public.shifts s
          where s.id = shift_requests.shift_id and s.org_id = shift_requests.org_id
            and shift_requests.employee_id = any (s.assigned_employee_ids)
            and exists (
              select 1 from public.schedules sc
              where sc.org_id = s.org_id and sc.status = 'published'
                and s.date between sc.week_start and sc.week_end))
        -- A swap names a coworker who is on another published shift.
        and (kind = 'drop' or exists (
          select 1 from public.shifts s2
          where s2.id = shift_requests.swap_shift_id and s2.org_id = shift_requests.org_id
            and shift_requests.swap_employee_id = any (s2.assigned_employee_ids)
            and not (shift_requests.employee_id = any (s2.assigned_employee_ids))
            and exists (
              select 1 from public.schedules sc
              where sc.org_id = s2.org_id and sc.status = 'published'
                and s2.date between sc.week_start and sc.week_end)))
      )
    ));
create policy "update" on public.shift_requests
  for update to authenticated
  using (
    (org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))))
    or (employee_id = (select private.current_employee_id()) and status = 'pending'))
  with check (
    (org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))))
    or (employee_id = (select private.current_employee_id()) and status = 'cancelled'));
create policy "delete" on public.shift_requests
  for delete to authenticated using (
    org_id = (select private.current_org_id()) and (
      (select private.is_org_admin())
      or ((select private.is_org_supervisor()) and private.is_student(employee_id))
    ));

-- user_profiles: read
drop policy "admins read org profiles" on public.user_profiles;
drop policy "read own profile" on public.user_profiles;
create policy "read" on public.user_profiles
  for select to authenticated using (
    user_id = (select auth.uid())
    or (org_id = (select private.current_org_id()) and (select private.is_org_admin())));
