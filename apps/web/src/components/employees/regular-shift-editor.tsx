'use client';

import { cn } from '@/lib/utils';
import { regularDayHours, regularWeekHours } from '@/lib/rule-engine';

export type RegularHours = Record<string, { start: string; end: string; lunchStart?: string; lunchEnd?: string }>;

const DAYS: [string, string][] = [
  ['sun', 'Sunday'], ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'],
  ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'],
];

const weekdays = (start: string, end: string, days = ['mon', 'tue', 'wed', 'thu', 'fri']): RegularHours =>
  Object.fromEntries(days.map(d => [d, { start, end }]));

const PRESETS: { label: string; value: RegularHours }[] = [
  { label: 'Mon–Fri 7:00–3:30', value: weekdays('07:00', '15:30') },
  { label: 'Mon–Fri 8:00–4:30', value: weekdays('08:00', '16:30') },
  { label: 'Mon–Fri 9:00–5:30', value: weekdays('09:00', '17:30') },
  { label: 'Mon–Thu 2:30–11:00', value: weekdays('14:30', '23:00', ['mon', 'tue', 'wed', 'thu']) },
];

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// A person's fixed weekly shift. Auto-Schedule puts their tasks inside it and
// fills the rest with off-desk work; days of 6 hours or more include a
// 30-minute unpaid lunch.
export function RegularShiftEditor({ value, onChange }: { value: RegularHours; onChange: (v: RegularHours) => void }) {
  const total = regularWeekHours({ regularHours: value });

  function setDay(day: string, next: RegularHours[string] | null) {
    const copy = { ...value };
    if (next) copy[day] = next; else delete copy[day];
    onChange(copy);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">
        For salaried staff. Auto-Schedule only gives them tasks inside these hours, books their lunch (the time you set,
        or 30 minutes around midday on days of 6 hours or more), and fills the rest with off-desk work. Leave empty for hourly workers (e.g. students), who are
        scheduled by availability instead.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map(p => (
          <button key={p.label} type="button" onClick={() => onChange(p.value)}
            className="rounded-full border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50">
            {p.label}
          </button>
        ))}
        <button type="button" disabled={!Object.keys(value).length}
          onClick={() => onChange(Object.fromEntries(Object.entries(value).map(([k, d]) => [k, { ...d, lunchStart: '12:00', lunchEnd: '12:30' }])))}
          className="rounded-full border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40">
          Lunch 12:00–12:30 every day
        </button>
        <button type="button" onClick={() => onChange({})}
          className="rounded-full border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-500 hover:bg-gray-50">
          No regular shift
        </button>
      </div>
      <div className="space-y-1">
        {DAYS.map(([key, label]) => {
          const day = value[key];
          const on = !!day?.start;
          return (
            <div key={key} className={cn('flex items-start gap-3 rounded-lg px-3 py-2', on ? 'bg-indigo-50/60' : 'bg-gray-50')}>
              <button type="button" role="switch" aria-checked={on} aria-label={`Works on ${label}`}
                onClick={() => setDay(key, on ? null : { start: '08:00', end: '16:30' })}
                className={cn('relative rounded-full transition-colors flex-shrink-0', on ? 'bg-indigo-500' : 'bg-gray-300')}
                style={{ height: 18, width: 32 }}>
                <span className={cn('absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-all', on ? 'left-[14px]' : 'left-[2px]')} />
              </button>
              <span className={cn('w-20 text-xs font-medium', on ? 'text-gray-700' : 'text-gray-500')}>{label}</span>
              {on ? (
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <input type="time" value={day.start} aria-label={`${label} start`}
                    onChange={e => setDay(key, { ...day, start: e.target.value })}
                    className="text-xs border border-gray-200 rounded-md px-2 py-1 text-gray-700" />
                  <span className="text-gray-500 text-xs">to</span>
                  <input type="time" value={day.end} aria-label={`${label} end`}
                    onChange={e => setDay(key, { ...day, end: e.target.value })}
                    className="text-xs border border-gray-200 rounded-md px-2 py-1 text-gray-700" />
                  <span className="ml-auto text-[11px] text-gray-500">{fmt(regularDayHours(day))}h paid</span>
                  {day.lunchStart ? (
                    <span className="basis-full flex items-center gap-2 pl-0.5 text-[11px] text-gray-600">
                      Lunch
                      <input type="time" value={day.lunchStart} aria-label={`${label} lunch start`}
                        onChange={e => setDay(key, { ...day, lunchStart: e.target.value })}
                        className="text-xs border border-gray-200 rounded-md px-2 py-0.5 text-gray-700" />
                      to
                      <input type="time" value={day.lunchEnd ?? ''} aria-label={`${label} lunch end`}
                        onChange={e => setDay(key, { ...day, lunchEnd: e.target.value })}
                        className="text-xs border border-gray-200 rounded-md px-2 py-0.5 text-gray-700" />
                      <button type="button" onClick={() => { const { lunchStart, lunchEnd, ...rest } = day; setDay(key, rest); }}
                        className="text-gray-500 hover:text-red-600 hover:underline">Remove</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setDay(key, { ...day, lunchStart: '12:00', lunchEnd: '12:30' })}
                      className="basis-full text-left pl-0.5 text-[11px] font-medium text-indigo-600 hover:underline">
                      + Set lunch time
                    </button>
                  )}
                </div>
              ) : <span className="text-xs text-gray-500">Off</span>}
            </div>
          );
        })}
      </div>
      <p className="text-sm font-medium text-gray-800">
        {total ? <>{fmt(total)} paid hours a week</> : 'No regular shift (scheduled by availability)'}
      </p>
    </div>
  );
}
