import { describe, expect, it } from 'vitest';
import {
  autoFill, checkAssignment, weekHours, regularWeekHours, regularDayHours,
  type EngineContext, type EngineEmployee, type EngineRule, type EngineShift, type EngineTaskType,
} from './rule-engine';

const STAFF = 'wt-staff';
const STUDENT = 'wt-student';

const emp = (id: string, workerTypeId: string, extra: Partial<EngineEmployee> = {}): EngineEmployee =>
  ({ id, firstName: id, lastName: '', isActive: true, workerTypeId, ...extra });

let seq = 0;
const shift = (date: string, start: string, end: string, extra: Partial<EngineShift> = {}): EngineShift =>
  ({ id: `s${++seq}`, date, startTime: start, endTime: end, minStaff: 1, assignedEmployeeIds: [], ...extra });

const rule = (ruleType: string, constraintType: 'hard' | 'soft', parameters: Record<string, unknown> = {}, extra: Partial<EngineRule> = {}): EngineRule =>
  ({ name: ruleType, ruleType, constraintType, isEnabled: true, parameters, ...extra });

const tasks: EngineTaskType[] = [
  { id: 'desk', name: '#LN1 Desk' },
  { id: 'fedex', name: 'Outgoing Shipment FedEx', allowedWorkerTypeIds: [STAFF] },
  { id: 'audit', name: 'LibCal Equipment Audit', allowedEmployeeIds: ['dana'] },
  { id: 'brk', name: '15 Minute Break', isBreak: true },
  { id: 'chat', name: 'LibAnswers', canOverlap: true },
];
const workerTypes = [{ id: STAFF, name: 'Staff' }, { id: STUDENT, name: 'Student' }];

const ctx = (shifts: EngineShift[], rules: EngineRule[] = []): EngineContext =>
  ({ shifts, timeOff: [], overrides: [], rules, taskTypes: tasks, workerTypes });

describe('task eligibility', () => {
  it('blocks a worker type the task is not open to', () => {
    const s = shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'fedex' });
    const c = checkAssignment(s, emp('sam', STUDENT), ctx([s]));
    expect(c.find(x => x.code === 'TASK_ELIGIBILITY')).toMatchObject({ severity: 'block', message: expect.stringContaining('Staff') });
    expect(checkAssignment(s, emp('pat', STAFF), ctx([s])).some(x => x.code === 'TASK_ELIGIBILITY')).toBe(false);
  });

  it('limits a task to named people when listed', () => {
    const s = shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'audit' });
    expect(checkAssignment(s, emp('pat', STAFF), ctx([s])).some(x => x.code === 'TASK_ELIGIBILITY')).toBe(true);
    expect(checkAssignment(s, emp('dana', STUDENT), ctx([s])).some(x => x.code === 'TASK_ELIGIBILITY')).toBe(false);
  });

  it('leaves unrestricted tasks open to everyone', () => {
    const s = shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'desk' });
    expect(checkAssignment(s, emp('sam', STUDENT), ctx([s]))).toEqual([]);
  });
});

describe('back-to-back tasks', () => {
  it('does not treat consecutive same-day tasks as missing rest', () => {
    const a = shift('2026-10-26', '09:00', '10:00', { assignedEmployeeIds: ['pat'] });
    const b = shift('2026-10-26', '10:00', '11:00');
    const c = checkAssignment(b, emp('pat', STAFF), ctx([a, b], [rule('MIN_REST_BETWEEN', 'hard', { hours: 10 })]));
    expect(c).toEqual([]);
  });

  it('still enforces rest between working days', () => {
    const a = shift('2026-10-26', '14:00', '23:00', { assignedEmployeeIds: ['pat'] });
    const b = shift('2026-10-27', '06:00', '10:00');
    const c = checkAssignment(b, emp('pat', STAFF), ctx([a, b], [rule('MIN_REST_BETWEEN', 'hard', { hours: 10 })]));
    expect(c.map(x => x.code)).toContain('MIN_REST');
  });

  it('still blocks overlapping tasks', () => {
    const a = shift('2026-10-26', '09:00', '10:00', { assignedEmployeeIds: ['pat'] });
    const b = shift('2026-10-26', '09:30', '10:30');
    expect(checkAssignment(b, emp('pat', STAFF), ctx([a, b])).map(x => x.code)).toContain('DOUBLE_BOOKED');
  });
});

describe('breaks', () => {
  it('short breaks are paid; meal breaks of 30 minutes or more are not', () => {
    const a = shift('2026-10-26', '09:00', '13:00', { assignedEmployeeIds: ['pat'] });
    const br = shift('2026-10-26', '13:00', '13:15', { taskTypeId: 'brk', assignedEmployeeIds: ['pat'] });
    const meal = shift('2026-10-26', '13:15', '13:45', { taskTypeId: 'brk', assignedEmployeeIds: ['pat'] });
    expect(weekHours(ctx([a, br, meal]), 'pat', '2026-10-26')).toBe(4.25);
  });

  it('warn when the person is not working next to the break', () => {
    const br = shift('2026-10-26', '13:00', '13:15', { taskTypeId: 'brk' });
    expect(checkAssignment(br, emp('pat', STAFF), ctx([br])).map(x => x.code)).toEqual(['BREAK_NOT_ON_SHIFT']);
  });
});

describe('rule scope by worker type', () => {
  it('applies a student-only cap to students only', () => {
    const cap = rule('MAX_HOURS_WEEK', 'hard', { hours: 3 }, { scopeWorkerTypes: [STUDENT] });
    const s = shift('2026-10-26', '09:00', '13:00');
    expect(checkAssignment(s, emp('sam', STUDENT), ctx([s], [cap])).map(x => x.code)).toContain('MAX_HOURS_WEEK');
    expect(checkAssignment(s, emp('pat', STAFF), ctx([s], [cap]))).toEqual([]);
  });
});

describe('autoFill on a pre-set day', () => {
  it('respects eligibility, keeps people in continuous blocks, and gives breaks to adjacent workers', () => {
    const slots = [
      shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'desk' }),
      shift('2026-10-26', '10:00', '11:00', { taskTypeId: 'desk' }),
      shift('2026-10-26', '11:00', '11:15', { taskTypeId: 'brk' }),
      shift('2026-10-26', '11:15', '12:00', { taskTypeId: 'desk' }),
      shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'fedex' }),
      shift('2026-10-26', '10:00', '11:00', { taskTypeId: 'fedex' }),
    ];
    const people = [emp('pat', STAFF), emp('sam', STUDENT)];
    const res = autoFill(slots, people, ctx(slots));
    const who = (s: EngineShift) => res.changes.find(c => c.shiftId === s.id)?.employeeIds ?? [];

    expect(res.unfilled).toEqual([]);
    // FedEx is staff-only.
    expect(who(slots[4])).toEqual(['pat']);
    expect(who(slots[5])).toEqual(['pat']);
    // The student holds the desk until the break.
    expect(who(slots[0])).toEqual(['sam']);
    expect(who(slots[1])).toEqual(['sam']);
    // The break goes to whoever works straight through it.
    const [onBreak] = who(slots[2]);
    expect(who(slots[3])).toEqual([onBreak]);
    expect([...who(slots[1]), ...who(slots[5])]).toContain(onBreak);
  });

  it('gives a mid-rotation break to whoever just finished a block', () => {
    const slots = [
      shift('2026-10-26', '10:00', '11:00', { taskTypeId: 'desk' }),
      shift('2026-10-26', '11:00', '12:00', { taskTypeId: 'desk' }),
      shift('2026-10-26', '11:00', '11:15', { taskTypeId: 'brk' }),
      shift('2026-10-26', '11:30', '12:30', { taskTypeId: 'desk' }),
    ];
    const res = autoFill(slots, [emp('amy', STUDENT), emp('bo', STUDENT)], ctx(slots));
    const who = (s: EngineShift) => res.changes.find(c => c.shiftId === s.id)?.employeeIds ?? [];
    expect(res.unfilled).toEqual([]);
    expect(who(slots[2])).toEqual(who(slots[0]));          // 10–11 person takes the 11:00 break
    expect(who(slots[3])).toEqual(who(slots[0]));          // …and returns at 11:30
    expect(who(slots[1])).not.toEqual(who(slots[0]));      // someone else covers 11–12
  });

  it('prefers the slot\'s usual person when they are free', () => {
    const s = shift('2026-10-26', '09:00', '10:00', { preferredEmployeeIds: ['zoe'] });
    const res = autoFill([s], [emp('amy', STAFF), emp('zoe', STAFF)], ctx([s]));
    expect(res.changes[0].employeeIds).toEqual(['zoe']);
  });

  it('explains why a restricted slot stays open', () => {
    const s = shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'fedex' });
    const res = autoFill([s], [emp('sam', STUDENT)], ctx([s]));
    expect(res.unfilled[0].reason).toBe('No one else is allowed to do this task.');
  });

  it('leaves a break open when nobody works next to it', () => {
    const br = shift('2026-10-26', '13:00', '13:15', { taskTypeId: 'brk' });
    const res = autoFill([br], [emp('pat', STAFF)], ctx([br]));
    expect(res.unfilled[0].reason).toBe('No one is working right before or after this break.');
  });
});

describe('existing rules', () => {
  it('blocks approved time off and warns on pending', () => {
    const s = shift('2026-10-26', '09:00', '17:00');
    const c: EngineContext = { ...ctx([s]), timeOff: [
      { employeeId: 'pat', startDate: '2026-10-26', endDate: '2026-10-26', status: 'approved' },
      { employeeId: 'sam', startDate: '2026-10-26', endDate: '2026-10-27', status: 'pending' },
    ] };
    expect(checkAssignment(s, emp('pat', STAFF), c).map(x => [x.code, x.severity])).toEqual([['TIME_OFF', 'block']]);
    expect(checkAssignment(s, emp('sam', STAFF), c).map(x => [x.code, x.severity])).toEqual([['TIME_OFF_PENDING', 'warn']]);
  });

  it('part-day leave only blocks the hours it covers', () => {
    const morning = shift('2026-10-26', '09:00', '12:00');
    const afternoon = shift('2026-10-26', '14:00', '16:00');
    const c: EngineContext = { ...ctx([morning, afternoon]), timeOff: [
      { employeeId: 'pat', startDate: '2026-10-26', endDate: '2026-10-26', status: 'approved', leaveType: 'Sick Leave', startTime: '13:00', endTime: '17:00' },
    ] };
    expect(checkAssignment(morning, emp('pat', STAFF), c)).toEqual([]);
    expect(checkAssignment(afternoon, emp('pat', STAFF), c).map(x => x.code)).toEqual(['TIME_OFF']);
  });

  it('caps daily hours across tasks', () => {
    const a = shift('2026-10-26', '08:00', '16:00', { assignedEmployeeIds: ['pat'] });
    const b = shift('2026-10-26', '16:00', '20:00');
    const c = checkAssignment(b, emp('pat', STAFF), ctx([a, b], [rule('MAX_HOURS_DAY', 'hard', { hours: 10 })]));
    expect(c.map(x => x.code)).toEqual(['MAX_HOURS_DAY']);
  });
});

describe('regular shifts and weekly targets', () => {
  const dayShift = { mon: { start: '08:00', end: '16:30' }, tue: { start: '08:00', end: '16:30' }, wed: { start: '08:00', end: '16:30' }, thu: { start: '08:00', end: '16:30' }, fri: { start: '08:00', end: '16:30' } };
  const week = ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30'];
  const target = (hours: number, workerType: string) => rule('MIN_HOURS_WEEK', 'soft', { hours }, { scopeWorkerTypes: [workerType] });

  it('counts an 8:00–16:30 week as 40 paid hours', () => {
    expect(regularWeekHours({ regularHours: dayShift })).toBe(40);
  });

  it('leaves part-day sick time unfilled', () => {
    const cory = emp('cory', STAFF, { regularHours: dayShift });
    const c: EngineContext = { ...ctx([]), timeOff: [
      { employeeId: 'cory', startDate: '2026-10-26', endDate: '2026-10-26', status: 'approved', startTime: '13:00', endTime: '16:30' },
    ] };
    const res = autoFill([], [cory], c, { fillDates: ['2026-10-26'], offDeskTaskId: 'off', lunchTaskId: 'brk' });
    const monday = res.created.map(s => `${s.startTime}-${s.endTime} ${s.title}`).sort();
    expect(monday).toEqual(['08:00-12:00 Off-desk work', '12:00-12:30 Lunch', '12:30-13:00 Off-desk work']);
  });

  it('keeps staff inside their regular shift', () => {
    const late = shift('2026-10-26', '18:00', '19:00');
    const c = checkAssignment(late, emp('cory', STAFF, { regularHours: dayShift }), ctx([late]));
    expect(c.map(x => x.code)).toEqual(['OFF_SHIFT']);
    const res = autoFill([late], [emp('cory', STAFF, { regularHours: dayShift })], ctx([late]));
    expect(res.unfilled[0].reason).toBe('No one else is working then.');
  });

  it('fills the rest of a regular shift with off-desk work and a lunch, reaching 40 hours', () => {
    const desk = shift('2026-10-26', '09:00', '11:00', { taskTypeId: 'desk' });
    const cory = emp('cory', STAFF, { regularHours: dayShift });
    const c = ctx([desk]);
    const res = autoFill([desk], [cory], c, { fillDates: week, offDeskTaskId: 'off', lunchTaskId: 'brk' });
    expect(res.changes[0].employeeIds).toEqual(['cory']);
    const monday = res.created.filter(s => s.date === '2026-10-26').map(s => `${s.title} ${s.startTime}-${s.endTime}`);
    expect(monday).toEqual(['Off-desk work 08:00-09:00', 'Off-desk work 11:00-12:00', 'Lunch 12:00-12:30', 'Off-desk work 12:30-16:30']);
    const all = [desk, ...res.created];
    desk.assignedEmployeeIds = ['cory'];
    expect(weekHours({ ...c, shifts: all }, 'cory', '2026-10-26')).toBe(40);
  });

  it('uses a scheduled meal break instead of adding a lunch, and skips days off', () => {
    const meal = shift('2026-10-27', '12:00', '12:30', { taskTypeId: 'brk', assignedEmployeeIds: ['cory'] });
    const c: EngineContext = { ...ctx([meal]), timeOff: [{ employeeId: 'cory', startDate: '2026-10-28', endDate: '2026-10-28', status: 'approved' }] };
    const res = autoFill([], [emp('cory', STAFF, { regularHours: dayShift })], c, { fillDates: week });
    expect(res.created.filter(s => s.date === '2026-10-27' && s.title === 'Lunch')).toEqual([]);
    expect(res.created.filter(s => s.date === '2026-10-28')).toEqual([]);
  });

  it('gives open slots to students below their target before staff', () => {
    const slots = [shift('2026-10-26', '09:00', '10:00'), shift('2026-10-26', '10:00', '11:00')];
    const people = [emp('cory', STAFF, { regularHours: dayShift }), emp('sam', STUDENT)];
    const res = autoFill(slots, people, ctx(slots, [target(40, STAFF), target(20, STUDENT)]));
    expect(res.changes.map(c => c.employeeIds[0])).toEqual(['sam', 'sam']);
  });

  it('never puts a student over the 20-hour cap', () => {
    const slots = Array.from({ length: 30 }, (_, i) => shift(['2026-10-25', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31'][i % 7], `${String(8 + Math.floor(i / 7)).padStart(2, '0')}:00`, `${String(9 + Math.floor(i / 7)).padStart(2, '0')}:00`));
    const cap = rule('MAX_HOURS_WEEK', 'hard', { hours: 20 }, { scopeWorkerTypes: [STUDENT] });
    const res = autoFill(slots, [emp('sam', STUDENT)], ctx(slots, [cap, target(20, STUDENT)]));
    expect(res.assignedCount).toBe(20);
  });
});

describe('multitasking, split availability, and set lunches', () => {
  it('lets anyone take a can-overlap task alongside other work, and counts the hour once', () => {
    const desk = shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'desk', assignedEmployeeIds: ['sam'] });
    const chat = shift('2026-10-26', '09:00', '09:30', { taskTypeId: 'chat' });
    expect(checkAssignment(chat, emp('sam', STUDENT), ctx([desk, chat]))).toEqual([]);
    chat.assignedEmployeeIds = ['sam'];
    expect(weekHours(ctx([desk, chat]), 'sam', '2026-10-26')).toBe(1);
  });

  it('warns (not blocks) on other overlaps, and Auto-Schedule never makes them', () => {
    const desk = shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'desk', assignedEmployeeIds: ['sam'] });
    const other = shift('2026-10-26', '09:30', '10:30', { taskTypeId: 'desk' });
    expect(checkAssignment(other, emp('sam', STUDENT), ctx([desk, other])).map(c => [c.code, c.severity])).toEqual([['DOUBLE_BOOKED', 'warn']]);
    const res = autoFill([other], [emp('sam', STUDENT)], ctx([desk, other]));
    expect(res.unfilled[0].reason).toBe('Everyone eligible is already working then.');
  });

  it('doubles up the person already on shift for a can-overlap task', () => {
    const desk = shift('2026-10-26', '09:00', '10:00', { taskTypeId: 'desk', assignedEmployeeIds: ['sam'] });
    const chat = shift('2026-10-26', '09:00', '09:30', { taskTypeId: 'chat' });
    const res = autoFill([chat], [emp('amy', STUDENT), emp('sam', STUDENT)], ctx([desk, chat]));
    expect(res.changes[0].employeeIds).toEqual(['sam']);
  });

  it('accepts more than one availability window in a day', () => {
    const avail = { mon: { start: '09:00', end: '12:00', more: [{ start: '17:00', end: '20:00' }] } };
    const evening = shift('2026-10-26', '18:00', '19:00');
    const midday = shift('2026-10-26', '13:00', '14:00');
    const c = ctx([evening, midday], [rule('PREFER_AVAILABILITY', 'hard', {})]);
    expect(checkAssignment(evening, emp('sam', STUDENT, { weeklyAvailability: avail }), c)).toEqual([]);
    expect(checkAssignment(midday, emp('sam', STUDENT, { weeklyAvailability: avail }), c)[0].message)
      .toBe('Outside their availability (09:00–12:00, 17:00–20:00).');
  });

  it('books a set lunch exactly, keeps tasks out of it, and counts it unpaid', () => {
    const day = { start: '08:00', end: '16:30', lunchStart: '13:00', lunchEnd: '13:45' };
    expect(regularDayHours(day)).toBe(7.75);
    const cory = emp('cory', STAFF, { regularHours: { mon: day } });
    const during = shift('2026-10-26', '13:00', '14:00');
    expect(checkAssignment(during, cory, ctx([during])).map(c => c.code)).toContain('OFF_SHIFT');
    const res = autoFill([], [cory], ctx([]), { fillDates: ['2026-10-26'] });
    expect(res.created.filter(s => s.title === 'Lunch').map(s => `${s.startTime}-${s.endTime}`)).toEqual(['13:00-13:45']);
  });
});

import { repeatDates } from './recurrence';
describe('recurring shifts', () => {
  it('every other Tuesday for six months', () => {
    const dates = repeatDates('2026-12-08', { everyWeeks: 2, weekdays: [2], until: '2027-06-08' });
    expect(dates.slice(0, 3)).toEqual(['2026-12-08', '2026-12-22', '2027-01-05']);
    expect(dates.at(-1)).toBe('2027-06-08');
    expect(dates.length).toBe(14);
  });
  it('several weekdays, starting mid-week', () => {
    expect(repeatDates('2026-12-09', { everyWeeks: 1, weekdays: [1, 3], until: '2026-12-21' }))
      .toEqual(['2026-12-09', '2026-12-14', '2026-12-16', '2026-12-21']);
  });
});

import { seasonFor, withSeasonHours } from './season-hours';

describe('season hours', () => {
  const seasons = [
    { id: 'spring', startDate: '2026-12-04', endDate: '2027-04-30' },
    { id: 'inter', startDate: '2026-12-14', endDate: '2027-01-09' },
  ];
  it('picks the most specific season for a date', () => {
    expect(seasonFor(seasons, '2026-12-08')?.id).toBe('spring');
    expect(seasonFor(seasons, '2026-12-20')?.id).toBe('inter');
    expect(seasonFor(seasons, '2026-08-01')).toBeNull();
  });
  it('swaps in only the parts set for the season', () => {
    const people = [
      { id: 'a', weeklyAvailability: { mon: { start: '17:00', end: '23:00' } }, regularHours: { mon: { start: '14:30', end: '23:00' } } },
      { id: 'b', weeklyAvailability: { mon: { start: '09:00', end: '17:00' } } },
    ];
    const rows = [{ employeeId: 'a', seasonId: 'inter', weeklyAvailability: {}, regularHours: { mon: { start: '08:00', end: '16:30' } } }];
    const out = withSeasonHours(people, rows, 'inter');
    expect(out[0].regularHours).toEqual({ mon: { start: '08:00', end: '16:30' } });
    expect(out[0].weeklyAvailability).toEqual(people[0].weeklyAvailability);
    expect(out[1]).toBe(people[1]);
    expect(withSeasonHours(people, rows, 'spring')).toEqual(people);
  });
});
