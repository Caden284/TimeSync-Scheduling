import { addDaysISO, parseISODate } from './dates';

export interface RepeatRule {
  everyWeeks: number;   // 1 = weekly, 2 = every other week, …
  weekdays: number[];   // 0 = Sunday … 6 = Saturday
  until: string;        // last possible date, yyyy-MM-dd
}

export const MAX_REPEATS = 400;

// Dates from `start` to `until` on the chosen weekdays, in every Nth week
// counted from the week `start` falls in (weeks run Sunday–Saturday).
export function repeatDates(start: string, rule: RepeatRule): string[] {
  const out: string[] = [];
  const startDow = parseISODate(start).getDay();
  const firstSunday = addDaysISO(start, -startDow);
  for (let week = 0; out.length < MAX_REPEATS; week += Math.max(1, rule.everyWeeks)) {
    const sunday = addDaysISO(firstSunday, week * 7);
    if (sunday > rule.until) break;
    for (const dow of [...rule.weekdays].sort()) {
      const date = addDaysISO(sunday, dow);
      if (date >= start && date <= rule.until) out.push(date);
    }
  }
  return out.slice(0, MAX_REPEATS);
}
