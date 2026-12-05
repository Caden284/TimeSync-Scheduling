-- ============================================================
-- Recurring shifts and multitasking.
--
-- • shifts.series_id links the shifts one "Repeat" created (e.g. every
--   other Tuesday at 2 pm until June), so they can be edited or deleted
--   together from any date onward.
-- • task_types.can_overlap marks tasks that can be done alongside other
--   work (e.g. answering LibAnswers while on the desk). Auto-Schedule may
--   put someone on one of these during another shift; overlapping time
--   counts once toward their hours.
-- Availability windows and set lunches live in the existing JSON columns
-- (employees.weekly_availability / regular_hours) and need no change.
-- ============================================================

alter table public.task_types add column can_overlap boolean not null default false;

alter table public.shifts add column series_id uuid;
create index shifts_series_idx on public.shifts(series_id, date) where series_id is not null;
