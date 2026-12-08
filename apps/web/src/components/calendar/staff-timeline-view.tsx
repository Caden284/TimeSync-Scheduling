'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { DAY_PARTS, useCalendarStore } from '@/store';
import { useAuth } from '@/context/auth-context';
import { useOrgData } from '@/lib/org-data';
import { loadSchedulingContext, toEngineShift } from '@/lib/scheduling';
import { weekRange } from '@/lib/dates';
import {
  checkAssignment, hoursTarget, hasRegularHours, paidHours,
  type EngineContext, type EngineEmployee, type EngineShift,
} from '@/lib/rule-engine';
import { cn } from '@/lib/utils';
import type { Shift } from '@/types';
import { useShiftHover } from './shift-hover-card';

// One row per person for the day shown, like a paper staff timeline: their
// tasks as blocks (same-time blocks packed into lanes so rows stay short),
// their regular shift or availability shaded behind, hours today and this
// week against their target, and a red flag on any block that breaks their
// availability, regular shift, time off, or a rule.

const MIN_HOUR_PX = 64;
const LANE_PX = 26;
const NAME_PX = 230;
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// Flags that describe the person's assignment, not the shift's headcount.
const IGNORE = new Set(['SHIFT_FULL', 'MAX_STAFFING', 'ALREADY_ASSIGNED', 'BREAK_NOT_ON_SHIFT']);

type Who = 'scheduled' | 'everyone' | 'staff' | 'students';

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
const span = (s: { startTime: string; endTime: string }): [number, number] => {
  const a = toMin(s.startTime);
  let b = toMin(s.endTime);
  if (b <= a) b += 1440;
  return [a, b];
};
const hourLabel = (h: number) => (h % 24 === 0 ? '12am' : h % 24 === 12 ? '12pm' : h % 24 < 12 ? `${h % 24}am` : `${(h % 24) - 12}pm`);
const fmtH = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));

// Greedy lane packing: same-time items sit side by side, not stacked rows.
function pack<T extends { startTime: string; endTime: string }>(items: T[]): { item: T; lane: number }[] {
  const ends: number[] = [];
  return [...items].sort((a, b) => span(a)[0] - span(b)[0]).map(item => {
    const [a, b] = span(item);
    let lane = ends.findIndex(e => e <= a);
    if (lane < 0) { lane = ends.length; ends.push(b); } else ends[lane] = b;
    return { item, lane };
  });
}

interface Props {
  shifts: Shift[];
  onShiftClick?: (shift: Shift) => void;
  // Supplies rules and people directly instead of loading them (previews, tests).
  preload?: { ctx: EngineContext; employees: EngineEmployee[] };
}

export function StaffTimelineView({ shifts, onShiftClick, preload }: Props) {
  const { currentDate, dayPart, nameQuery, peopleSort } = useCalendarStore();
  const query = nameQuery.trim().toLowerCase();
  const { profile } = useAuth();
  const { workerTypes } = useOrgData();
  const { bind, card } = useShiftHover();
  const [who, setWho] = useState<Who>('scheduled');
  const [base, setBase] = useState<{ ctx: EngineContext; employees: EngineEmployee[] } | null>(preload ?? null);
  const week = weekRange(currentDate);

  // Rules, time off, availability and people for the week shown.
  useEffect(() => {
    if (preload || !profile?.orgId) return;
    let live = true;
    loadSchedulingContext(profile.orgId, week.start, week.end)
      .then(({ ctx, engineEmployees }) => { if (live) setBase({ ctx, employees: engineEmployees.filter(e => e.isActive !== false) }); })
      .catch(() => { if (live) setBase({ ctx: { shifts: [], timeOff: [], overrides: [], rules: [] }, employees: [] }); });
    return () => { live = false; };
  }, [profile?.orgId, week.start]);

  // The calendar's shifts are the freshest copy of this week.
  const ctx = useMemo<EngineContext | null>(() => {
    if (!base) return null;
    const ids = new Set(shifts.map(s => s.id));
    return { ...base.ctx, shifts: [...base.ctx.shifts.filter(s => !ids.has(s.id)), ...shifts.map(toEngineShift)] };
  }, [base, shifts]);

  const dayShifts = useMemo(() => shifts.filter(s => s.date === currentDate), [shifts, currentDate]);

  // Hours axis: the chosen part of the day, trimmed to when anything happens.
  const [startH, endH] = useMemo(() => {
    const part = DAY_PARTS[dayPart];
    let a = 24, b = 0;
    for (const s of dayShifts) { const [x, y] = span(s); a = Math.min(a, Math.floor(x / 60)); b = Math.max(b, Math.ceil(y / 60)); }
    if (a >= b) { a = 7; b = 23; }
    return [Math.max(a, part.start / 60), Math.min(b, part.end / 60)].map(Math.round) as [number, number];
  }, [dayShifts, dayPart]);
  const hours = Array.from({ length: Math.max(1, endH - startH) }, (_, i) => startH + i);
  // Hours stretch to fill the screen; narrow screens scroll sideways.
  const scroller = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [base]);
  const HOUR_PX = Math.max(MIN_HOUR_PX, Math.floor((room - NAME_PX - 2) / hours.length));
  const width = hours.length * HOUR_PX;
  const x = (min: number) => ((min - startH * 60) / 60) * HOUR_PX;
  const visible = (s: { startTime: string; endTime: string }) => { const [a, b] = span(s); return a < endH * 60 && b > startH * 60; };

  const studentType = workerTypes.find(w => w.name.toLowerCase().startsWith('student'))?.id;
  const typeOf = (id?: string | null) => workerTypes.find(w => w.id === id);

  const rows = useMemo(() => {
    if (!ctx || !base) return [];
    return base.employees
      .map(emp => {
        const mine = dayShifts.filter(s => (s.assignedEmployeeIds ?? []).includes(emp.id));
        const engineMine = mine.map(toEngineShift);
        const dayHours = paidHours(ctx, engineMine);
        const weekHours = paidHours(ctx, ctx.shifts.filter(s => s.date >= week.start && s.date <= week.end && s.assignedEmployeeIds.includes(emp.id)));
        const issues = new Map<string, string[]>();
        for (const s of engineMine) {
          const without: EngineShift = { ...s, assignedEmployeeIds: s.assignedEmployeeIds.filter(id => id !== emp.id) };
          const msgs = checkAssignment(without, emp, ctx).filter(c => !IGNORE.has(c.code)).map(c => c.message);
          if (msgs.length) issues.set(s.id, msgs);
        }
        const dow = DOW[parseISO(currentDate + 'T00:00:00').getDay()];
        const band = hasRegularHours(emp) ? emp.regularHours?.[dow] : emp.weeklyAvailability?.[dow];
        const override = ctx.overrides.find(o => o.employeeId === emp.id && o.date === currentDate);
        const off = ctx.timeOff.find(t => t.employeeId === emp.id && t.status === 'approved' && currentDate >= t.startDate && currentDate <= t.endDate);
        // A name search matching the person shows their whole day; otherwise
        // only their blocks whose name matches.
        const personMatch = !query || `${emp.firstName} ${emp.lastName}`.toLowerCase().includes(query);
        const shown = mine.filter(visible).filter(s => personMatch || (s.title ?? '').toLowerCase().includes(query));
        return {
          emp, shifts: shown, personMatch, dayHours, weekHours, issues,
          target: hoursTarget(emp, ctx.rules), regular: hasRegularHours(emp),
          band: band?.start && band?.end ? band : null,
          unavailable: (override && !override.isAvailable) || !!off ? (off ? `${off.leaveType ?? 'Time off'}${off.startTime && off.endTime ? ` ${off.startTime.slice(0, 5)}–${off.endTime.slice(0, 5)}` : ''}` : 'Unavailable') : null,
        };
      })
      .filter(r => !query || r.personMatch || r.shifts.length > 0)
      .filter(r => who === 'everyone' ? true
        : who === 'staff' ? r.emp.workerTypeId !== studentType
        : who === 'students' ? r.emp.workerTypeId === studentType
        : r.shifts.length > 0)
      .sort((a, b) => (peopleSort === 'last'
        ? `${a.emp.lastName} ${a.emp.firstName}`.localeCompare(`${b.emp.lastName} ${b.emp.firstName}`, undefined, { sensitivity: 'base' })
        : `${a.emp.firstName} ${a.emp.lastName}`.localeCompare(`${b.emp.firstName} ${b.emp.lastName}`, undefined, { sensitivity: 'base' })));
  }, [ctx, base, dayShifts, who, studentType, currentDate, startH, endH, query, peopleSort]);

  const open = dayShifts.filter(s => visible(s) && (s.assignedEmployeeIds?.length ?? 0) < (s.minStaff ?? 1)
    && (!query || (s.title ?? '').toLowerCase().includes(query)));
  const issueCount = rows.reduce((a, r) => a + r.issues.size, 0);
  const dateLabel = format(parseISO(currentDate + 'T00:00:00'), 'EEEE, MMMM d, yyyy');

  if (!ctx) {
    return <div className="flex h-full items-center justify-center"><Loader2 className="animate-spin text-indigo-500" size={22} /></div>;
  }

  const block = (shift: Shift, lane: number, notes?: string[], openSlot?: boolean) => {
    const [a, b] = span(shift);
    const left = Math.max(0, x(a));
    const w = Math.max(10, Math.min(width, x(b)) - left);
    const color = shift.color ?? '#6366f1';
    const need = (shift.minStaff ?? 1) - (shift.assignedEmployeeIds?.length ?? 0);
    return (
      <button
        key={shift.id}
        onClick={() => onShiftClick?.(shift)}
        {...bind(shift, notes)}
        aria-label={`${shift.title ?? 'Shift'} ${shift.startTime.slice(0, 5)} to ${shift.endTime.slice(0, 5)}${notes?.length ? ', has problems' : ''}`}
        className={cn('absolute rounded px-1 text-left text-[10.5px] leading-[1.15] overflow-hidden hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
          notes?.length && 'ring-2 ring-red-500', openSlot && 'border border-dashed')}
        style={{
          left, width: w, top: 4 + lane * LANE_PX, height: LANE_PX - 3,
          backgroundColor: openSlot ? '#fff' : `${color}40`,
          borderColor: openSlot ? color : undefined,
          borderLeft: openSlot ? undefined : `3px solid ${color}`,
          color: '#1f2937',
        }}>
        <span className="block truncate font-medium">
          {notes?.length ? <AlertTriangle size={9} className="mr-0.5 inline text-red-600" /> : null}
          {shift.title ?? 'Shift'}
        </span>
        {openSlot && <span className="block truncate text-[9.5px] text-amber-700">needs {need}</span>}
      </button>
    );
  };

  const grid = hours.map(h => <div key={h} className="absolute inset-y-0 border-l border-gray-100" style={{ left: x(h * 60) }} />);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-100 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-gray-800">{dateLabel}</h3>
        <div className="flex items-center gap-3 text-xs text-gray-500">
          <span>{rows.filter(r => r.shifts.length).length} people working</span>
          <span className={open.length ? 'text-amber-600' : ''}>{open.length} open</span>
          {issueCount > 0 && <span className="flex items-center gap-1 text-red-600"><AlertTriangle size={11} />{issueCount} conflict{issueCount === 1 ? '' : 's'}</span>}
        </div>
        <div role="group" aria-label="Who to show" className="ml-auto flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
          {([['scheduled', 'Working'], ['everyone', 'Everyone'], ['staff', 'Staff'], ['students', 'Students']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setWho(id)} aria-pressed={who === id}
              className={cn('rounded-md px-2.5 py-1 text-xs font-medium', who === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700')}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div ref={scroller} className="flex-1 overflow-auto">
        <div style={{ width: NAME_PX + width }} className="min-w-full">
          {/* Hour header */}
          <div className="sticky top-0 z-20 flex border-b border-gray-200 bg-white">
            <div className="sticky left-0 z-30 shrink-0 border-r border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700" style={{ width: NAME_PX }}>
              Staff member
            </div>
            <div className="relative h-9" style={{ width }}>
              {hours.map(h => (
                <div key={h} className="absolute top-0 h-full border-l border-gray-200 pl-1.5 pt-2 text-xs font-semibold text-gray-700" style={{ left: x(h * 60), width: HOUR_PX }}>
                  {hourLabel(h)}
                </div>
              ))}
            </div>
          </div>

          {/* Open slots, packed */}
          {open.length > 0 && (() => {
            const placed = pack(open);
            const lanes = Math.max(1, ...placed.map(p => p.lane + 1));
            return (
              <div className="flex border-b border-amber-200 bg-amber-50/40">
                <div className="sticky left-0 z-10 shrink-0 border-r border-gray-200 bg-amber-50 px-3 py-2" style={{ width: NAME_PX }}>
                  <p className="text-sm font-medium text-amber-800">Open slots</p>
                  <p className="text-[11px] text-amber-700">{open.length} need staff</p>
                </div>
                <div className="relative" style={{ width, height: Math.max(44, lanes * LANE_PX + 8) }}>
                  {grid}
                  {placed.map(({ item, lane }) => block(item, lane, undefined, true))}
                </div>
              </div>
            );
          })()}

          {rows.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-gray-500">
              {who === 'scheduled' ? 'No one is scheduled in this part of the day.' : 'No one matches this filter.'}
            </p>
          )}

          {rows.map(r => {
            const placed = pack(r.shifts);
            const lanes = Math.max(1, ...placed.map(p => p.lane + 1));
            const type = typeOf(r.emp.workerTypeId);
            const limit = r.target ?? 40;
            const [ba, bb] = r.band ? span({ startTime: r.band.start, endTime: r.band.end }) : [0, 0];
            return (
              <div key={r.emp.id} className="flex border-b border-gray-100 hover:bg-gray-50/40">
                <div className="sticky left-0 z-10 shrink-0 border-r border-gray-200 bg-white px-3 py-1.5" style={{ width: NAME_PX }}>
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm text-gray-900">{peopleSort === 'last' ? `${r.emp.lastName}, ${r.emp.firstName}` : `${r.emp.firstName} ${r.emp.lastName}`}</p>
                    {type && <span className="shrink-0 rounded px-1 text-[9px] font-semibold text-white" style={{ backgroundColor: type.color }}>{type.name}</span>}
                    {r.issues.size > 0 && <AlertTriangle size={12} className="shrink-0 text-red-600" aria-label={`${r.issues.size} conflicts`} />}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                      <div className={cn('h-full rounded-full', r.weekHours > limit + 0.01 ? 'bg-red-500' : r.target && r.weekHours < r.target - 0.01 ? 'bg-amber-400' : 'bg-green-500')}
                        style={{ width: `${Math.min(100, (r.weekHours / limit) * 100)}%` }} />
                    </div>
                    <span className="shrink-0 text-[10.5px] tabular-nums text-gray-500">{fmtH(r.dayHours)}h today · {fmtH(r.weekHours)}{r.target ? `/${r.target}` : ''}h wk</span>
                  </div>
                </div>
                <div className="relative" style={{ width, height: Math.max(44, lanes * LANE_PX + 8) }}>
                  {r.band && (
                    <div className={cn('absolute inset-y-0', r.regular ? 'bg-indigo-50' : 'bg-green-50')}
                      style={{ left: Math.max(0, x(ba)), width: Math.max(0, Math.min(width, x(bb)) - Math.max(0, x(ba))) }}
                      title={`${r.regular ? 'Regular shift' : 'Available'} ${r.band.start}–${r.band.end}`} />
                  )}
                  {grid}
                  {r.unavailable && (
                    <div className="absolute inset-0 flex items-center bg-[repeating-linear-gradient(45deg,#fee2e2,#fee2e2_6px,#fff_6px,#fff_12px)] pl-2 text-[11px] font-medium text-red-700">
                      {r.unavailable}
                    </div>
                  )}
                  {placed.map(({ item, lane }) => block(item, lane, r.issues.get(item.id)))}
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap gap-4 border-t border-gray-100 bg-gray-50/60 px-4 py-2.5 text-[11px] text-gray-500">
            <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-indigo-50 border border-indigo-100" />Regular shift</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-green-50 border border-green-100" />Available</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm ring-2 ring-red-500" />Conflict (hover for why)</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border border-dashed border-gray-400" />Open slot</span>
            <span>Bar: hours this week vs target</span>
          </div>
        </div>
      </div>
      {card}
    </div>
  );
}
