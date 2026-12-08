'use client';

import { Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WeeklyAvailability, WeeklyAvailabilityDay } from '@/types';

const DAYS: [keyof WeeklyAvailability, string][] = [
  ['sun', 'Sunday'], ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'],
  ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'],
];

const OFF: WeeklyAvailabilityDay = { start: '', end: '' };

// Weekly availability with any number of time windows per day (e.g. a
// student in 9:00–12:00 and again 17:00–20:00). Stored as the first window
// plus `more`, so older records stay valid.
export function AvailabilityEditor({ value, onChange, tone = 'light' }: {
  value: WeeklyAvailability; onChange: (v: WeeklyAvailability) => void; tone?: 'light';
}) {
  const windows = (d: WeeklyAvailabilityDay) => (d.start ? [{ start: d.start, end: d.end }, ...(d.more ?? [])] : []);
  const setWindows = (key: keyof WeeklyAvailability, list: { start: string; end: string }[]) =>
    onChange({ ...value, [key]: list.length ? { start: list[0].start, end: list[0].end, ...(list.length > 1 ? { more: list.slice(1) } : {}) } : OFF });

  return (
    <div className="space-y-1.5">
      {DAYS.map(([key, label]) => {
        const list = windows(value[key] ?? OFF);
        const on = list.length > 0;
        return (
          <div key={key} className={cn('flex items-start gap-3 rounded-lg px-3 py-2', on ? 'bg-indigo-50/60' : 'bg-gray-50', tone)}>
            <label className="flex w-28 shrink-0 items-center gap-2 pt-1 text-sm text-gray-800">
              <input type="checkbox" checked={on}
                onChange={() => setWindows(key, on ? [] : [{ start: '09:00', end: '17:00' }])} />
              {label}
            </label>
            {on ? (
              <div className="flex-1 space-y-1">
                {list.map((w, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="time" value={w.start} aria-label={`${label} window ${i + 1} start`}
                      onChange={e => setWindows(key, list.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))}
                      className="text-xs border border-gray-200 rounded-md px-2 py-1 text-gray-700" />
                    <span className="text-gray-500 text-xs">to</span>
                    <input type="time" value={w.end} aria-label={`${label} window ${i + 1} end`}
                      onChange={e => setWindows(key, list.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))}
                      className="text-xs border border-gray-200 rounded-md px-2 py-1 text-gray-700" />
                    {list.length > 1 && (
                      <button type="button" onClick={() => setWindows(key, list.filter((_, j) => j !== i))}
                        aria-label={`Remove ${label} window ${i + 1}`} className="rounded p-0.5 text-gray-500 hover:text-red-600 hover:bg-red-50">
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
                <button type="button" onClick={() => setWindows(key, [...list, { start: '17:00', end: '20:00' }])}
                  className="flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline">
                  <Plus size={11} /> Add another time
                </button>
              </div>
            ) : <span className="pt-1 text-xs text-gray-500">Not available</span>}
          </div>
        );
      })}
    </div>
  );
}
