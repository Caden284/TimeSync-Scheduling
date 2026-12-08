// ============================================================
// Rule engine: decides whether an employee can take a shift.
//
// Pure functions with no browser or database access, so the same checks run
// in the assignment picker, the auto-scheduler, and the AI Copilot's server
// tools. Hard rules block an assignment; soft rules warn.
// ============================================================

export interface EngineShift {
  id: string;
  date: string;               // yyyy-MM-dd
  startTime: string;          // HH:mm or HH:mm:ss
  endTime: string;
  title?: string | null;
  departmentId?: string | null;
  locationId?: string | null;
  minStaff?: number | null;
  maxStaff?: number | null;
  assignedEmployeeIds: string[];
  assignedEmployeeNames?: string[];
  taskTypeId?: string | null;
  preferredEmployeeIds?: string[] | null;  // "usually worked by" — preferred when eligible
}

// What a shift slot is for, and who may work it. Empty lists mean anyone.
export interface EngineTaskType {
  id: string;
  name: string;
  isBreak?: boolean | null;
  // Can be done alongside other work (e.g. answering LibAnswers on the desk).
  canOverlap?: boolean | null;
  allowedWorkerTypeIds?: string[] | null;
  allowedEmployeeIds?: string[] | null;
}

export interface EngineWorkerType {
  id: string;
  name: string;
}

export interface EngineEmployee {
  id: string;
  firstName: string;
  lastName: string;
  role?: string | null;
  isActive?: boolean | null;
  workerTypeId?: string | null;
  // Fixed weekly shift (e.g. staff Mon–Fri 8:00–16:30). When set it replaces
  // availability: tasks go inside it, and Auto-Schedule fills the rest of it
  // with off-desk work so these people get their full contracted hours.
  regularHours?: Record<string, DayWindow | undefined> | null;
  weeklyAvailability?: Record<string, DayWindow | undefined> | null;
}

// One day of availability or of a regular shift. `more` holds extra windows
// (e.g. a student in 9–12 and again 17–20); `lunchStart`/`lunchEnd` fix a
// staff member's lunch on that day.
export interface DayWindow {
  start: string;
  end: string;
  more?: { start: string; end: string }[] | null;
  lunchStart?: string | null;
  lunchEnd?: string | null;
}

export function dayRanges(day?: DayWindow | null): { start: string; end: string }[] {
  if (!day) return [];
  return [{ start: day.start, end: day.end }, ...(day.more ?? [])].filter(r => r?.start && r?.end);
}

export interface EngineTimeOff {
  employeeId?: string | null;
  startDate: string;
  endDate: string;
  status: string;             // pending | approved | denied
  leaveType?: string | null;
  // Set for part-day leave (e.g. out sick 13:00–17:00 on each day).
  startTime?: string | null;
  endTime?: string | null;
}

// The minutes of `date` a time-off entry covers, or null if none.
export function timeOffWindow(t: EngineTimeOff, date: string): [number, number] | null {
  if (date < t.startDate || date > t.endDate) return null;
  if (!t.startTime || !t.endTime) return [0, 1440];
  return [toMinutes(t.startTime), toMinutes(t.endTime)];
}

export interface EngineOverride {
  employeeId: string;
  date: string;
  isAvailable: boolean;
  altStartTime?: string | null;
  altEndTime?: string | null;
  reason?: string | null;
}

export interface EngineRule {
  name: string;
  ruleType: string;
  constraintType: 'hard' | 'soft';
  isEnabled: boolean;
  parameters?: Record<string, unknown> | null;
  scopeDepts?: string[] | null;
  scopeLocations?: string[] | null;
  scopeRoles?: string[] | null;
  scopeWorkerTypes?: string[] | null;
}

export interface EngineContext {
  shifts: EngineShift[];      // every shift in a window around the dates being checked
  timeOff: EngineTimeOff[];
  overrides: EngineOverride[];
  rules: EngineRule[];
  taskTypes?: EngineTaskType[];
  workerTypes?: EngineWorkerType[];
}

export type Severity = 'block' | 'warn';

export interface Conflict {
  code: string;
  severity: Severity;
  message: string;
  ruleName?: string;
}

// ── Rule metadata (shared with the Rules UI) ─────────────────────────────────

interface RuleParam { key: string; label: string; unit: string; defaultValue: number }

export const RULE_PARAMS: Record<string, RuleParam> = {
  MAX_HOURS_DAY:        { key: 'hours', label: 'Max hours per day',            unit: 'hours', defaultValue: 12 },
  MAX_HOURS_WEEK:       { key: 'hours', label: 'Max hours per week',           unit: 'hours', defaultValue: 40 },
  MIN_HOURS_WEEK:       { key: 'hours', label: 'Weekly hours target',          unit: 'hours', defaultValue: 40 },
  MIN_REST_BETWEEN:     { key: 'hours', label: 'Minimum rest between shifts',  unit: 'hours', defaultValue: 10 },
  MAX_CONSECUTIVE_DAYS: { key: 'days',  label: 'Max consecutive working days', unit: 'days',  defaultValue: 6 },
  MINIMIZE_OVERTIME:    { key: 'hours', label: 'Overtime starts after',        unit: 'hours', defaultValue: 40 },
  MIN_STAFFING:         { key: 'count', label: 'Minimum people per shift',     unit: 'people', defaultValue: 1 },
  MAX_STAFFING:         { key: 'count', label: 'Maximum people per shift',     unit: 'people', defaultValue: 5 },
};

const ENFORCED = new Set([
  ...Object.keys(RULE_PARAMS),
  'PREFER_AVAILABILITY', 'BALANCE_HOURS', 'BALANCE_WEEKENDS',
]);

// Rule types that need data TimeSync doesn't track yet (skills, certifications, …).
export function isRuleEnforced(ruleType: string): boolean {
  return ENFORCED.has(ruleType);
}

export function ruleValue(rule: Pick<EngineRule, 'ruleType' | 'parameters'>): number {
  const meta = RULE_PARAMS[rule.ruleType];
  const p = rule.parameters ?? {};
  // Older rules stored the threshold as a free-text `value`.
  const raw = (meta && p[meta.key]) ?? p.value ?? p.hours ?? p.days ?? p.count;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : meta?.defaultValue ?? 0;
}

// ── Time math ────────────────────────────────────────────────────────────────

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

// Absolute [start, end) in minutes; shifts ending at or before their start run past midnight.
function interval(s: Pick<EngineShift, 'date' | 'startTime' | 'endTime'>): [number, number] {
  const base = dayNumber(s.date) * 1440;
  const start = base + toMinutes(s.startTime);
  let end = base + toMinutes(s.endTime);
  if (end <= start) end += 1440;
  return [start, end];
}

export function shiftHours(s: Pick<EngineShift, 'date' | 'startTime' | 'endTime'>): number {
  const [a, b] = interval(s);
  return (b - a) / 60;
}

// ── Tasks ────────────────────────────────────────────────────────────────────

const taskIndex = new WeakMap<EngineTaskType[], Map<string, EngineTaskType>>();

export function taskOf(ctx: Pick<EngineContext, 'taskTypes'>, shift: Pick<EngineShift, 'taskTypeId'>): EngineTaskType | undefined {
  if (!shift.taskTypeId || !ctx.taskTypes) return undefined;
  let map = taskIndex.get(ctx.taskTypes);
  if (!map) { map = new Map(ctx.taskTypes.map(t => [t.id, t])); taskIndex.set(ctx.taskTypes, map); }
  return map.get(shift.taskTypeId);
}

export const isBreakShift = (ctx: Pick<EngineContext, 'taskTypes'>, shift: Pick<EngineShift, 'taskTypeId'>) =>
  !!taskOf(ctx, shift)?.isBreak;

// Hours that count toward daily/weekly limits; breaks don't.
// Paid hours. Short breaks (under 30 minutes) are paid; meal breaks of 30
// minutes or more are not.
export function workHours(ctx: Pick<EngineContext, 'taskTypes'>, s: EngineShift): number {
  const h = shiftHours(s);
  return isBreakShift(ctx, s) && h >= 0.5 ? 0 : h;
}

const isMeal = (ctx: Pick<EngineContext, 'taskTypes'>, s: EngineShift) => isBreakShift(ctx, s) && shiftHours(s) >= 0.5;

// Paid hours of a set of shifts with overlapping time counted once (someone
// on the desk and LibAnswers at 9–10 worked one hour, not two).
export function paidHours(ctx: Pick<EngineContext, 'taskTypes'>, shifts: EngineShift[]): number {
  const spans = shifts.filter(s => !isMeal(ctx, s)).map(interval).sort((a, b) => a[0] - b[0]);
  let total = 0, curS = -Infinity, curE = -Infinity;
  for (const [a, b] of spans) {
    if (a > curE) { if (curE > curS) total += curE - curS; curS = a; curE = b; }
    else curE = Math.max(curE, b);
  }
  if (curE > curS) total += curE - curS;
  return total / 60;
}

// Paid hours per person across a set of shifts (overlaps counted once).
// `who` gives each shift's people (defaults to its assignments).
export function hoursByPerson(ctx: Pick<EngineContext, 'taskTypes'>, shifts: EngineShift[],
  who: (s: EngineShift) => string[] = s => s.assignedEmployeeIds): Map<string, number> {
  const per = new Map<string, EngineShift[]>();
  for (const s of shifts) for (const id of who(s)) per.set(id, [...(per.get(id) ?? []), s]);
  return new Map([...per].map(([id, list]) => [id, paidHours(ctx, list)]));
}

export function hasRegularHours(emp: Pick<EngineEmployee, 'regularHours'>): boolean {
  return Object.values(emp.regularHours ?? {}).some(d => d?.start && d?.end);
}

// Paid hours of a regular shift: minus its set lunch, or a 30-minute unpaid
// meal break on any day of 6 hours or more.
export function regularDayHours(day?: DayWindow | null): number {
  if (!day?.start || !day?.end) return 0;
  let mins = toMinutes(day.end) - toMinutes(day.start);
  if (mins <= 0) mins += 1440;
  const lunch = lunchMinutes(day);
  return (lunch !== null ? mins - lunch : mins >= 360 ? mins - 30 : mins) / 60;
}

function lunchMinutes(day: DayWindow): number | null {
  if (!day.lunchStart || !day.lunchEnd) return null;
  const m = toMinutes(day.lunchEnd) - toMinutes(day.lunchStart);
  return m > 0 ? m : null;
}

export function regularWeekHours(emp: Pick<EngineEmployee, 'regularHours'>): number {
  return DOW_KEYS.reduce((sum, k) => sum + regularDayHours(emp.regularHours?.[k]), 0);
}

// The weekly hours someone should reach: the highest enabled "Weekly hours
// target" rule that covers them (by worker type or role), or none.
export function hoursTarget(emp: EngineEmployee, rules: EngineRule[]): number | null {
  let target: number | null = null;
  for (const r of rules) {
    if (r.ruleType !== 'MIN_HOURS_WEEK' || !r.isEnabled) continue;
    if (r.scopeRoles?.length && !r.scopeRoles.includes(emp.role ?? '')) continue;
    if (r.scopeWorkerTypes?.length && !r.scopeWorkerTypes.includes(emp.workerTypeId ?? '')) continue;
    target = Math.max(target ?? 0, ruleValue(r));
  }
  return target;
}

// Who may work a task: listed people always may; otherwise anyone of an
// allowed worker type. No lists at all means everyone.
export function canDoTask(task: EngineTaskType | undefined, emp: Pick<EngineEmployee, 'id' | 'workerTypeId'>): boolean {
  if (!task) return true;
  const types = task.allowedWorkerTypeIds ?? [];
  const people = task.allowedEmployeeIds ?? [];
  if (!types.length && !people.length) return true;
  return people.includes(emp.id) || (!!emp.workerTypeId && types.includes(emp.workerTypeId));
}

export function eligibilityLabel(task: EngineTaskType, workerTypes: EngineWorkerType[] = []): string {
  const names = (task.allowedWorkerTypeIds ?? [])
    .map(id => workerTypes.find(w => w.id === id)?.name)
    .filter(Boolean) as string[];
  const people = task.allowedEmployeeIds?.length ?? 0;
  if (!names.length && !people) return 'Anyone';
  const parts = names.length ? [names.join(' or ')] : [];
  if (people) parts.push(`${people} named ${people === 1 ? 'person' : 'people'}`);
  return parts.join(' + ');
}

function weekStartDay(iso: string): number {
  const n = dayNumber(iso);
  // 1970-01-01 was a Thursday; shift so weeks start on Sunday.
  return n - ((n + 4) % 7);
}

const DOW_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DOW_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

function dayOfWeek(iso: string): number {
  return (dayNumber(iso) + 4) % 7;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// ── Checks ───────────────────────────────────────────────────────────────────

function ruleApplies(rule: EngineRule, shift: EngineShift, emp: EngineEmployee): boolean {
  if (!rule.isEnabled) return false;
  if (rule.scopeDepts?.length && !rule.scopeDepts.includes(shift.departmentId ?? '')) return false;
  if (rule.scopeLocations?.length && !rule.scopeLocations.includes(shift.locationId ?? '')) return false;
  if (rule.scopeRoles?.length && !rule.scopeRoles.includes(emp.role ?? '')) return false;
  if (rule.scopeWorkerTypes?.length && !rule.scopeWorkerTypes.includes(emp.workerTypeId ?? '')) return false;
  return true;
}

const severityOf = (rule: EngineRule): Severity => (rule.constraintType === 'hard' ? 'block' : 'warn');

// Per-employee shift lists, kept by autoFill so large pre-set weeks stay fast.
type IndexedContext = EngineContext & { byEmployee?: Map<string, EngineShift[]> };

export function employeeShifts(ctx: EngineContext, employeeId: string, excludeShiftId?: string): EngineShift[] {
  const indexed = (ctx as IndexedContext).byEmployee;
  const list = indexed ? indexed.get(employeeId) ?? [] : ctx.shifts.filter(s => s.assignedEmployeeIds.includes(employeeId));
  return excludeShiftId ? list.filter(s => s.id !== excludeShiftId) : list;
}

export function weekHours(ctx: EngineContext, employeeId: string, isoInWeek: string, excludeShiftId?: string): number {
  const ws = weekStartDay(isoInWeek);
  return paidHours(ctx, employeeShifts(ctx, employeeId, excludeShiftId).filter(s => weekStartDay(s.date) === ws));
}

export function checkAssignment(shift: EngineShift, emp: EngineEmployee, ctx: EngineContext): Conflict[] {
  const out: Conflict[] = [];
  const name = `${emp.firstName} ${emp.lastName}`.trim();

  if (emp.isActive === false) {
    out.push({ code: 'INACTIVE', severity: 'block', message: `${name} is no longer active.` });
  }
  if (shift.assignedEmployeeIds.includes(emp.id)) {
    out.push({ code: 'ALREADY_ASSIGNED', severity: 'block', message: `${name} is already on this shift.` });
    return out;
  }
  if (shift.maxStaff && shift.assignedEmployeeIds.length >= shift.maxStaff) {
    out.push({ code: 'SHIFT_FULL', severity: 'block', message: `This shift is full (max ${shift.maxStaff}).` });
  }

  const task = taskOf(ctx, shift);
  if (task && !canDoTask(task, emp)) {
    out.push({ code: 'TASK_ELIGIBILITY', severity: 'block',
      message: `${task.name} is limited to ${eligibilityLabel(task, ctx.workerTypes)}.` });
  }

  const [start, end] = interval(shift);
  const mine = employeeShifts(ctx, emp.id, shift.id);

  // A break belongs to someone working right before or after it.
  if (task?.isBreak && !mine.some(o => !isBreakShift(ctx, o) && (interval(o)[1] === start || interval(o)[0] === end))) {
    out.push({ code: 'BREAK_NOT_ON_SHIFT', severity: 'warn',
      message: `${name} isn't working right before or after this break.` });
  }

  // Overlapping work: fine when either task can be done alongside others;
  // otherwise allowed by hand with a warning (Auto-Schedule never does it).
  for (const other of mine) {
    const [os, oe] = interval(other);
    if (start < oe && os < end && !task?.canOverlap && !taskOf(ctx, other)?.canOverlap) {
      out.push({
        code: 'DOUBLE_BOOKED', severity: 'warn',
        message: `Overlaps ${other.title || 'a shift'} ${other.startTime.slice(0, 5)}–${other.endTime.slice(0, 5)} they're already on.`,
      });
    }
  }

  // Approved time off blocks; pending time off is worth knowing about.
  for (const t of ctx.timeOff) {
    if (t.employeeId !== emp.id || t.status === 'denied') continue;
    const w = timeOffWindow(t, shift.date);
    const [ss, se] = interval(shift).map(m => m - dayNumber(shift.date) * 1440);
    if (w && ss < w[1] && w[0] < se) {
      const hours = t.startTime && t.endTime ? ` ${t.startTime.slice(0, 5)}–${t.endTime.slice(0, 5)}` : '';
      out.push(t.status === 'approved'
        ? { code: 'TIME_OFF', severity: 'block', message: `On approved time off${hours} (${t.leaveType ?? 'leave'}).` }
        : { code: 'TIME_OFF_PENDING', severity: 'warn', message: `Has a pending time-off request${hours} for this day.` });
    }
  }

  const rules = ctx.rules.filter(r => ruleApplies(r, shift, emp));
  const byType = (t: string) => rules.filter(r => r.ruleType === t);

  // Availability: governed by PREFER_AVAILABILITY. Disabled rule → skip;
  // no such rule at all → warn so the admin still sees it.
  const availRule = ctx.rules.find(r => r.ruleType === 'PREFER_AVAILABILITY');
  if (!availRule || ruleApplies(availRule, shift, emp)) {
    const sev: Severity = availRule ? severityOf(availRule) : 'warn';
    const issue = availabilityIssue(shift, emp, ctx);
    if (issue) out.push({ code: 'AVAILABILITY', severity: sev, message: issue, ruleName: availRule?.name });
  }

  const off = offShiftIssue(shift, emp, ctx);
  if (off) out.push({ code: 'OFF_SHIFT', severity: 'warn', message: off });

  for (const r of byType('MAX_HOURS_DAY')) {
    const limit = ruleValue(r);
    const total = paidHours(ctx, [...mine.filter(s => s.date === shift.date), shift]);
    if (total > limit) {
      out.push({ code: 'MAX_HOURS_DAY', severity: severityOf(r), ruleName: r.name,
        message: `Would work ${fmt(total)}h that day (limit ${fmt(limit)}h).` });
    }
  }

  const ws = weekStartDay(shift.date);
  const week = paidHours(ctx, [...mine.filter(s => weekStartDay(s.date) === ws), shift]);
  for (const r of byType('MAX_HOURS_WEEK')) {
    const limit = ruleValue(r);
    if (week > limit) {
      out.push({ code: 'MAX_HOURS_WEEK', severity: severityOf(r), ruleName: r.name,
        message: `Would work ${fmt(week)}h this week (limit ${fmt(limit)}h).` });
    }
  }
  for (const r of byType('MINIMIZE_OVERTIME')) {
    const limit = ruleValue(r);
    if (week > limit) {
      out.push({ code: 'OVERTIME', severity: severityOf(r), ruleName: r.name,
        message: `Puts them into overtime (${fmt(week)}h this week).` });
    }
  }

  // Rest is measured between working days; back-to-back tasks and split
  // shifts on the same day are one stretch of work.
  for (const r of byType('MIN_REST_BETWEEN')) {
    const minRest = ruleValue(r) * 60;
    for (const other of mine) {
      if (other.date === shift.date) continue;
      const [os, oe] = interval(other);
      const gap = os >= end ? os - end : start >= oe ? start - oe : -1;
      if (gap >= 0 && gap < minRest) {
        out.push({ code: 'MIN_REST', severity: severityOf(r), ruleName: r.name,
          message: `Only ${fmt(gap / 60)}h rest next to their ${other.date} shift (needs ${fmt(minRest / 60)}h).` });
      }
    }
  }

  for (const r of byType('MAX_CONSECUTIVE_DAYS')) {
    const limit = ruleValue(r);
    const days = new Set(mine.map(s => dayNumber(s.date)));
    const d = dayNumber(shift.date);
    let run = 1;
    for (let i = d - 1; days.has(i); i--) run++;
    for (let i = d + 1; days.has(i); i++) run++;
    if (run > limit) {
      out.push({ code: 'MAX_CONSECUTIVE_DAYS', severity: severityOf(r), ruleName: r.name,
        message: `Would be ${run} days in a row (limit ${fmt(limit)}).` });
    }
  }

  for (const r of byType('MAX_STAFFING')) {
    const limit = ruleValue(r);
    if (shift.assignedEmployeeIds.length + 1 > limit) {
      out.push({ code: 'MAX_STAFFING', severity: severityOf(r), ruleName: r.name,
        message: `Shift would have ${shift.assignedEmployeeIds.length + 1} people (limit ${fmt(limit)}).` });
    }
  }

  return out;
}

// Outside someone's regular shift, or during its set lunch (only for people
// who have a regular shift).
function offShiftIssue(shift: EngineShift, emp: EngineEmployee, ctx: EngineContext): string | null {
  if (!hasRegularHours(emp)) return null;
  const day = emp.regularHours?.[DOW_KEYS[dayOfWeek(shift.date)]];
  if (!day?.start || !day?.end) return `Doesn't work ${DOW_NAMES[dayOfWeek(shift.date)]}.`;
  const [start, end] = interval(shift);
  const base = dayNumber(shift.date) * 1440;
  const ws = base + toMinutes(day.start);
  let we = base + toMinutes(day.end);
  if (we <= ws) we += 1440;
  if (start < ws || end > we) return `Outside their regular shift (${day.start}–${day.end}).`;
  if (day.lunchStart && day.lunchEnd && !isBreakShift(ctx, shift)) {
    const ls = base + toMinutes(day.lunchStart), le = base + toMinutes(day.lunchEnd);
    if (start < le && ls < end) return `During their lunch (${day.lunchStart}–${day.lunchEnd}).`;
  }
  return null;
}

function availabilityIssue(shift: EngineShift, emp: EngineEmployee, ctx: EngineContext): string | null {
  const [start, end] = [toMinutes(shift.startTime), toMinutes(shift.endTime)];
  const override = ctx.overrides.find(o => o.employeeId === emp.id && o.date === shift.date);
  if (override) {
    if (!override.isAvailable) return `Marked unavailable this day${override.reason ? ` (${override.reason})` : ''}.`;
    if (override.altStartTime && override.altEndTime &&
        (start < toMinutes(override.altStartTime) || end > toMinutes(override.altEndTime))) {
      return `Only available ${override.altStartTime.slice(0, 5)}–${override.altEndTime.slice(0, 5)} that day.`;
    }
    return null;
  }
  if (hasRegularHours(emp)) return null;                          // their regular shift decides (OFF_SHIFT)
  const avail = emp.weeklyAvailability;
  if (!avail || Object.keys(avail).length === 0) return null;   // never set → no constraint
  const ranges = dayRanges(avail[DOW_KEYS[dayOfWeek(shift.date)]]);
  if (!ranges.length) return `Not available on ${DOW_NAMES[dayOfWeek(shift.date)]}.`;
  const endsNextDay = toMinutes(shift.endTime) <= toMinutes(shift.startTime);
  const fits = !endsNextDay && ranges.some(r => start >= toMinutes(r.start) && end <= toMinutes(r.end));
  if (!fits) return `Outside their availability (${ranges.map(r => `${r.start}–${r.end}`).join(', ')}).`;
  return null;
}

export function worstSeverity(conflicts: Conflict[]): 'ok' | Severity {
  if (conflicts.some(c => c.severity === 'block')) return 'block';
  return conflicts.length ? 'warn' : 'ok';
}

// ── Staffing targets ─────────────────────────────────────────────────────────

export function staffTarget(shift: EngineShift, rules: EngineRule[]): number {
  let target = shift.minStaff ?? 1;
  for (const r of rules) {
    if (r.ruleType !== 'MIN_STAFFING' || !r.isEnabled) continue;
    if (r.scopeDepts?.length && !r.scopeDepts.includes(shift.departmentId ?? '')) continue;
    if (r.scopeLocations?.length && !r.scopeLocations.includes(shift.locationId ?? '')) continue;
    target = Math.max(target, ruleValue(r));
  }
  return shift.maxStaff ? Math.min(target, shift.maxStaff) : target;
}

// ── Auto-scheduling ──────────────────────────────────────────────────────────

export interface AutoFillResult {
  // Final assignment lists for every shift that changed.
  changes: { shiftId: string; employeeIds: string[]; employeeNames: string[]; added: string[] }[];
  unfilled: { shiftId: string; label: string; missing: number; reason: string }[];
  assignedCount: number;
  // New shifts to create: off-desk work and lunch filling people's regular shifts.
  created: EngineShift[];
}

export interface AutoFillOptions {
  // Days whose regular shifts get filled with off-desk work (yyyy-MM-dd).
  fillDates?: string[];
  offDeskTaskId?: string | null;   // task for the off-desk blocks
  lunchTaskId?: string | null;     // break task for the 30-minute meal break
}

// Greedy fill, earliest shifts first. For each open slot pick the eligible
// employee with no blocking conflicts, scoring (lower wins):
//   warnings, hours that week and that day, weekend load (BALANCE_WEEKENDS),
//   overlapping restricted slots they'd be needed for, minus a bonus for the
//   slot's "usually worked by" people and for picking up right where their
//   previous task ends (so pre-set days become continuous blocks instead of
//   scattered hours).
// Break slots go only to someone working right before or after the break.
export function autoFill(targets: EngineShift[], employees: EngineEmployee[], ctx: EngineContext, options: AutoFillOptions = {}): AutoFillResult {
  const work: IndexedContext = {
    ...ctx,
    shifts: ctx.shifts.map(s => ({ ...s, assignedEmployeeIds: [...s.assignedEmployeeIds], assignedEmployeeNames: [...(s.assignedEmployeeNames ?? [])] })),
    byEmployee: new Map(),
  };
  const byId = new Map(work.shifts.map(s => [s.id, s]));
  const index = (s: EngineShift, empId: string) => {
    const list = work.byEmployee!.get(empId);
    if (list) list.push(s); else work.byEmployee!.set(empId, [s]);
  };

  const balanceWeekends = ctx.rules.some(r => r.ruleType === 'BALANCE_WEEKENDS' && r.isEnabled);
  const active = employees.filter(e => e.isActive !== false);
  const result: AutoFillResult = { changes: [], unfilled: [], assignedCount: 0, created: [] };
  const targetOf = new Map(active.map(e => [e.id, hoursTarget(e, ctx.rules)]));

  // Who could ever do each slot (task eligibility only). Slots few people can
  // do go first among those starting together, and while they're open their
  // people are kept free for them where someone else can cover.
  const eligible = new Map(targets.map(t => [t.id, active.filter(e => canDoTask(taskOf(ctx, t), e)).length]));
  const isBreak = (s: EngineShift) => isBreakShift(ctx, s);
  // A break goes ahead of work starting at the same moment, so whoever just
  // finished a block takes it before being chained into the next one.
  const ordered = targets
    .map(t => byId.get(t.id) ?? { ...t, assignedEmployeeIds: [...t.assignedEmployeeIds], assignedEmployeeNames: [...(t.assignedEmployeeNames ?? [])] })
    .sort((a, b) => interval(a)[0] - interval(b)[0] || Number(isBreak(b)) - Number(isBreak(a))
      || eligible.get(a.id)! - eligible.get(b.id)! || a.id.localeCompare(b.id));
  for (const s of ordered) if (!byId.has(s.id)) { work.shifts.push(s); byId.set(s.id, s); }
  for (const s of work.shifts) for (const id of s.assignedEmployeeIds) index(s, id);
  const changed = new Map<string, string[]>();
  const lunches = fillRegularShifts(work, active, options, 'lunch');

  const restricted = ordered.filter(s => !isBreak(s) && eligible.get(s.id)! < active.length);
  const overlapping = (s: EngineShift) => {
    const [a, b] = interval(s);
    return restricted.filter(o => o !== s && o.date === s.date && interval(o)[0] < b && a < interval(o)[1]);
  };
  const scarcity = (shift: EngineShift, emp: EngineEmployee) => overlapping(shift)
    .filter(o => o.assignedEmployeeIds.length < staffTarget(o, ctx.rules) && canDoTask(taskOf(ctx, o), emp))
    .reduce((sum, o) => sum + 400 / Math.max(1, eligible.get(o.id)!), 0);

  let mealTaken = false;   // someone next to this meal break already has one today
  const score = (shift: EngineShift, emp: EngineEmployee, conflicts: Conflict[]): number | null => {
    const [start, end] = interval(shift);
    const sameDay = employeeShifts(work, emp.id).filter(s => s.date === shift.date);
    const worked = sameDay.filter(s => !isBreak(s));
    const before = worked.some(s => interval(s)[1] === start);
    const after = worked.some(s => interval(s)[0] === end);
    const dayHours = paidHours(work, sameDay);
    // Already working right then (only possible on can-overlap tasks): they're
    // there anyway, so doubling them up beats pulling someone else in.
    const alongside = sameDay.some(s => !isBreak(s) && interval(s)[0] < end && start < interval(s)[1]);

    if (isBreak(shift)) {
      if (!before && !after) return null;
      // One meal break a day.
      if (shiftHours(shift) >= 0.5 && sameDay.some(s => isBreak(s) && shiftHours(s) >= 0.5)) { mealTaken = true; return null; }
      const breaksToday = sameDay.filter(isBreak).length;
      // Someone working through the break, with the longest day and no break
      // yet, gets it first.
      return conflicts.length * 1000 + breaksToday * 300 - (before && after ? 200 : 0) - dayHours * 10;
    }
    // Picking up within half an hour (e.g. after a break slot) still counts.
    const adjacent = before || after || worked.some(s => {
      const [a, b] = interval(s);
      return (start - b >= 0 && start - b <= 30) || (a - end >= 0 && a - end <= 30);
    });
    const weekendLoad = balanceWeekends
      ? employeeShifts(work, emp.id).filter(s => [0, 6].includes(dayOfWeek(s.date))).length
      : 0;
    const preferred = shift.preferredEmployeeIds?.includes(emp.id) ? 500 : 0;
    // Coming back from their own break beats picking someone else up.
    const returning = sameDay.some(s => isBreak(s) && interval(s)[1] === start);
    const flow = returning ? 250 : adjacent ? 150 : sameDay.length ? -100 : 0;   // continue a block; avoid split days
    const week = weekHours(work, emp.id, shift.date);
    // Hourly people (no regular shift) below their weekly target go first:
    // people with a regular shift are paid for those hours either way.
    const target = targetOf.get(emp.id);
    const toTarget = target && !hasRegularHours(emp) && week < target ? 300 + (target - week) * 20 : 0;
    return conflicts.length * 1000 + week * 10 + dayHours * 8
      + weekendLoad * 50 + scarcity(shift, emp) - preferred - flow - toTarget - (alongside ? 200 : 0);
  };

  {
    for (const shift of ordered) {
      const target = staffTarget(shift, ctx.rules);
      let lastReasons: Conflict[] = [];

      while (shift.assignedEmployeeIds.length < target) {
        let best: { emp: EngineEmployee; score: number } | null = null;
        const blockers: Conflict[] = [];
        let offShift = false;   // someone could have taken this break but isn't working next to it
        mealTaken = false;
        for (const emp of active) {
          const conflicts = checkAssignment(shift, emp, work);
          if (worstSeverity(conflicts) === 'block') { blockers.push(...conflicts.filter(c => c.severity === 'block')); continue; }
          // Never automatically schedule someone outside their regular shift
          // or on two things at once (unless the task allows overlap).
          const off = conflicts.find(c => c.code === 'OFF_SHIFT' || c.code === 'DOUBLE_BOOKED');
          if (off) { blockers.push({ ...off, severity: 'block' }); continue; }
          const value = score(shift, emp, conflicts.filter(c => c.code !== 'BREAK_NOT_ON_SHIFT'));
          if (value === null) { offShift = true; continue; }
          if (!best || value < best.score) best = { emp, score: value };
        }
        if (!best) {
          lastReasons = mealTaken ? [{ code: 'MEAL_TAKEN', severity: 'warn', message: '' }]
            : offShift ? [{ code: 'BREAK_NOT_ON_SHIFT', severity: 'warn', message: '' }] : blockers;
          break;
        }
        shift.assignedEmployeeIds.push(best.emp.id);
        shift.assignedEmployeeNames = [...(shift.assignedEmployeeNames ?? []), `${best.emp.firstName} ${best.emp.lastName}`.trim()];
        index(shift, best.emp.id);
        changed.set(shift.id, [...(changed.get(shift.id) ?? []), best.emp.id]);
        result.assignedCount++;
      }

      const missing = target - shift.assignedEmployeeIds.length;
      if (missing > 0) {
        result.unfilled.push({
          shiftId: shift.id,
          label: `${shift.title || 'Shift'} · ${shift.date} ${shift.startTime.slice(0, 5)}`,
          missing,
          reason: active.length === 0 ? 'No active employees.' : mostCommon(lastReasons) ?? 'No one is eligible.',
        });
      }
    }
  }

  result.created = [...lunches, ...fillRegularShifts(work, active, options, 'gaps')]
    .sort((a, b) => interval(a)[0] - interval(b)[0]);

  for (const shift of ordered) {
    const added = changed.get(shift.id);
    if (added) {
      result.changes.push({
        shiftId: shift.id,
        employeeIds: shift.assignedEmployeeIds,
        employeeNames: shift.assignedEmployeeNames ?? [],
        added,
      });
    }
  }
  return result;
}

// For people with a regular shift: a 30-minute unpaid lunch near the middle of
// any day of 6 hours or more (reserved before tasks are handed out, unless a
// meal break is already scheduled), then off-desk work for whatever the tasks
// leave, so they get their contracted hours. Days off (approved time off,
// unavailable overrides) are skipped.
function fillRegularShifts(work: EngineContext, people: EngineEmployee[], options: AutoFillOptions, phase: 'lunch' | 'gaps'): EngineShift[] {
  const created: EngineShift[] = [];
  const fmtTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  for (const emp of people) {
    if (!hasRegularHours(emp)) continue;
    const name = `${emp.firstName} ${emp.lastName}`.trim();
    for (const date of options.fillDates ?? []) {
      const day = emp.regularHours?.[DOW_KEYS[dayOfWeek(date)]];
      if (!day?.start || !day?.end) continue;
      const leave = work.timeOff.filter(t => t.employeeId === emp.id && t.status === 'approved')
        .map(t => timeOffWindow(t, date)).filter((w): w is [number, number] => !!w);
      if (leave.some(([a, b]) => a === 0 && b === 1440)) continue;
      if (work.overrides.some(o => o.employeeId === emp.id && o.date === date && !o.isAvailable)) continue;

      const base = dayNumber(date) * 1440;
      const ws = toMinutes(day.start);
      let we = toMinutes(day.end);
      if (we <= ws) we += 1440;
      const busy = employeeShifts(work, emp.id)
        .map(s => interval(s).map(m => m - base) as [number, number])
        // Part-day leave (e.g. out sick for the afternoon) is not filled either.
        .concat(leave)
        .filter(([a, b]) => a < we && b > ws)
        .sort((x, y) => x[0] - y[0]);
      const gapsOf = (taken: [number, number][]) => {
        const gaps: [number, number][] = [];
        let cursor = ws;
        for (const [a, b] of taken) {
          if (a > cursor) gaps.push([cursor, Math.min(a, we)]);
          cursor = Math.max(cursor, b);
        }
        if (cursor < we) gaps.push([cursor, we]);
        return gaps;
      };

      const add = (start: number, end: number, title: string, taskTypeId?: string | null) => {
        const s: EngineShift = {
          id: `new:${emp.id}:${date}:${start}`, date, startTime: fmtTime(start), endTime: fmtTime(end), title,
          minStaff: 1, assignedEmployeeIds: [emp.id], assignedEmployeeNames: [name], taskTypeId: taskTypeId ?? null,
        };
        work.shifts.push(s);
        const indexed = (work as IndexedContext).byEmployee;
        if (indexed) indexed.set(emp.id, [...(indexed.get(emp.id) ?? []), s]);
        created.push(s);
        return [start, end] as [number, number];
      };

      const hasMeal = employeeShifts(work, emp.id).some(s => s.date === date && isBreakShift(work, s) && shiftHours(s) >= 0.5);
      // A lunch set on their regular shift goes exactly there when it's free.
      const setLunch = day.lunchStart && day.lunchEnd
        ? [toMinutes(day.lunchStart), toMinutes(day.lunchEnd)] as [number, number] : null;
      const lunchFree = setLunch && setLunch[1] > setLunch[0] && !busy.some(([a, b]) => a < setLunch[1] && setLunch[0] < b);
      if (phase === 'lunch' && !hasMeal && setLunch && lunchFree) {
        busy.push(add(setLunch[0], setLunch[1], 'Lunch', options.lunchTaskId));
        busy.sort((x, y) => x[0] - y[0]);
      } else if (phase === 'lunch' && we - ws >= 360 && !hasMeal) {
        const mid = (ws + we) / 2;
        const fits = gapsOf(busy).filter(([a, b]) => b - a >= 30);
        if (fits.length) {
          const place = ([a, b]: [number, number]) => Math.min(Math.max(Math.round((mid - 15) / 30) * 30, a), b - 30);
          const gap = fits.sort((x, y) => Math.abs(place(x) + 15 - mid) - Math.abs(place(y) + 15 - mid))[0];
          const at = place(gap);
          busy.push(add(at, at + 30, 'Lunch', options.lunchTaskId));
          busy.sort((x, y) => x[0] - y[0]);
        }
      }
      if (phase === 'gaps') {
        for (const [a, b] of gapsOf(busy)) {
          if (b - a >= 5) add(a, b, 'Off-desk work', options.offDeskTaskId);
        }
      }
    }
  }
  return created.sort((a, b) => interval(a)[0] - interval(b)[0]);
}

function mostCommon(conflicts: Conflict[]): string | null {
  if (!conflicts.length) return null;
  const counts = new Map<string, number>();
  for (const c of conflicts) counts.set(c.code, (counts.get(c.code) ?? 0) + 1);
  const [code] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const labels: Record<string, string> = {
    DOUBLE_BOOKED: 'Everyone eligible is already working then.',
    TIME_OFF: 'Remaining staff are on time off.',
    AVAILABILITY: 'No one else is available then.',
    MAX_HOURS_WEEK: 'Everyone else would exceed the weekly hour cap.',
    MAX_HOURS_DAY: 'Everyone else would exceed the daily hour cap.',
    MIN_REST: 'Everyone else would get too little rest.',
    MAX_CONSECUTIVE_DAYS: 'Everyone else would work too many days in a row.',
    OVERTIME: 'Everyone else would go into overtime.',
    SHIFT_FULL: 'Shift reached its maximum staff.',
    MAX_STAFFING: 'Shift reached its maximum staff.',
    TASK_ELIGIBILITY: 'No one else is allowed to do this task.',
    OFF_SHIFT: 'No one else is working then.',
    MEAL_TAKEN: 'Everyone working then already has a meal break today (not needed).',
    BREAK_NOT_ON_SHIFT: 'No one is working right before or after this break.',
  };
  return labels[code] ?? conflicts.find(c => c.code === code)!.message;
}
