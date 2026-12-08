// Approved time off (sick call-outs included) as the calendar shows it: who
// is out each day and which shifts lose someone because of it.

import { timeOffWindow } from './rule-engine';
import { formatTime } from './utils';
import type { Shift } from '@/types';

export interface CallOut {
  id: string;
  employeeId?: string | null;
  employeeName: string;
  leaveType?: string | null;
  startDate: string;
  endDate: string;
  startTime?: string | null;
  endTime?: string | null;
}

const minutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };

export function callOutsOn(callOuts: CallOut[], date: string): CallOut[] {
  return callOuts.filter(c => c.startDate <= date && date <= c.endDate);
}

export function isPartDay(c: CallOut) {
  return !!(c.startTime && c.endTime);
}

// "all day" or "1 PM–5 PM".
export function callOutHours(c: CallOut) {
  return isPartDay(c) ? `${formatTime(c.startTime!)}–${formatTime(c.endTime!)}` : 'all day';
}

export function isSick(c: CallOut) {
  return /sick/i.test(c.leaveType ?? '');
}

// People on the shift who are out for any part of it.
export function outOnShift(shift: Shift, callOuts: CallOut[]): CallOut[] {
  const ids = shift.assignedEmployeeIds ?? shift.assignments.map(a => a.employeeId);
  if (!ids.length) return [];
  const start = minutes(shift.startTime);
  let end = minutes(shift.endTime);
  if (end <= start) end += 1440;
  return callOuts.filter(c => {
    if (!c.employeeId || !ids.includes(c.employeeId)) return false;
    const w = timeOffWindow({ ...c, status: 'approved' }, shift.date);
    return !!w && start < w[1] && w[0] < end;
  });
}
