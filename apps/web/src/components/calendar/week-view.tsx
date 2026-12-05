'use client';

import { cn, formatTime } from '@/lib/utils';
import { useCalendarStore } from '@/store';
import type { Shift } from '@/types';
import { useShiftHover } from './shift-hover-card';
import { format, parseISO, isToday, addDays, startOfWeek } from 'date-fns';
import { Plus } from 'lucide-react';

interface WeekViewProps {
  shifts: Shift[];
  onShiftClick: (shift: Shift) => void;
  onCreateShift?: (date: string, employeeId?: string) => void;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getWeekDates(currentDate: string) {
  const d = parseISO(currentDate + 'T00:00:00');
  const start = startOfWeek(d, { weekStartsOn: 0 });
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function WeekView({ shifts, onShiftClick, onCreateShift }: WeekViewProps) {
  const { currentDate, selectedShiftIds, selectShift, filters, nameSort } = useCalendarStore();
  const weekDates = getWeekDates(currentDate);
  const { bind, card } = useShiftHover();

  // Off-desk work and lunches are each person's own time; they're shown in
  // the Staff view, which keeps this view to the slots that need covering.
  const personal = (s: Shift) => s.title === 'Off-desk work' || s.title === 'Lunch';
  const hiddenPersonal = shifts.filter(personal).length;

  function getShiftsForDate(date: Date): Shift[] {
    const dateStr = format(date, 'yyyy-MM-dd');
    return shifts.filter((s) => {
      if (s.date !== dateStr || personal(s)) return false;
      if (filters.departmentIds?.length && !filters.departmentIds.includes(s.departmentId ?? '')) return false;
      return true;
    });
  }

  return (
    <div className="flex flex-col h-full">
      {/* Day header row */}
      <div className="grid grid-cols-7 border-b border-gray-200 bg-white sticky top-0 z-10">
        {weekDates.map((date, i) => {
          const today = isToday(date);
          return (
            <div
              key={i}
              className={cn(
                'py-3 px-2 text-center border-r border-gray-100 last:border-r-0',
                today && 'bg-indigo-50/60'
              )}
            >
              <p className={cn('text-xs font-medium uppercase tracking-wide',
                today ? 'text-indigo-600' : 'text-gray-500'
              )}>
                {DAYS[i]}
              </p>
              <p className={cn(
                'text-xl font-bold mt-0.5',
                today ? 'text-indigo-600' : 'text-gray-900'
              )}>
                {format(date, 'd')}
              </p>
              {today && (
                <div className="mx-auto h-1 w-1 rounded-full bg-indigo-600 mt-1" />
              )}
            </div>
          );
        })}
      </div>

      {hiddenPersonal > 0 && (
        <p className="border-b border-gray-100 bg-gray-50 px-3 py-1 text-[11px] text-gray-500">
          {hiddenPersonal} off-desk and lunch blocks are hidden here; switch to the Staff view to see each person&apos;s full day.
        </p>
      )}

      {/* Shift grid */}
      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-7 min-h-full divide-x divide-gray-100">
          {weekDates.map((date, dayIdx) => {
            const dayShifts = getShiftsForDate(date);
            const today = isToday(date);
            const dateStr = format(date, 'yyyy-MM-dd');

            // Group shifts by time block
            const dayShiftGroups = {
              morning: dayShifts.filter((s) => s.startTime < '12:00:00'),
              afternoon: dayShifts.filter((s) => s.startTime >= '12:00:00' && s.startTime < '17:00:00'),
              evening: dayShifts.filter((s) => s.startTime >= '17:00:00'),
            };

            return (
              <div
                key={dayIdx}
                className={cn(
                  'min-h-full p-2 flex flex-col gap-1.5',
                  today ? 'bg-indigo-50/30' : 'bg-white hover:bg-gray-50/50',
                )}
              >
                {/* Morning block */}
                {dayShiftGroups.morning.length > 0 && (
                  <ShiftTimeBlock
                    label="Morning"
                    shifts={dayShiftGroups.morning}
                    selectedIds={selectedShiftIds}
                    onShiftClick={(s) => { selectShift(s.id); onShiftClick(s); }}
                    bind={bind}
                    sort={nameSort}
                  />
                )}

                {/* Afternoon block */}
                {dayShiftGroups.afternoon.length > 0 && (
                  <ShiftTimeBlock
                    label="Afternoon"
                    shifts={dayShiftGroups.afternoon}
                    selectedIds={selectedShiftIds}
                    onShiftClick={(s) => { selectShift(s.id); onShiftClick(s); }}
                    bind={bind}
                    sort={nameSort}
                  />
                )}

                {/* Evening block */}
                {dayShiftGroups.evening.length > 0 && (
                  <ShiftTimeBlock
                    label="Evening"
                    shifts={dayShiftGroups.evening}
                    selectedIds={selectedShiftIds}
                    onShiftClick={(s) => { selectShift(s.id); onShiftClick(s); }}
                    bind={bind}
                    sort={nameSort}
                  />
                )}

                {/* Empty state / add button */}
                {dayShifts.length === 0 && (
                  <button
                    onClick={() => onCreateShift?.(dateStr)}
                    className="flex-1 flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-gray-200 text-gray-400 hover:border-indigo-300 hover:text-indigo-500 hover:bg-indigo-50/30 transition-colors min-h-[80px]"
                  >
                    <Plus size={16} />
                    <span className="text-[10px]">Add shift</span>
                  </button>
                )}

                {/* Add more button */}
                {dayShifts.length > 0 && (
                  <button
                    onClick={() => onCreateShift?.(dateStr)}
                    className="flex items-center justify-center gap-1 rounded-md border border-dashed border-gray-200 py-1 text-[10px] text-gray-400 hover:border-indigo-300 hover:text-indigo-500 hover:bg-indigo-50/30 transition-colors"
                  >
                    <Plus size={10} />
                    Add
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {card}
    </div>
  );
}

function ShiftTimeBlock({
  label, shifts, selectedIds, onShiftClick, bind, sort,
}: {
  sort: 'time' | 'az' | 'za';
  label: string;
  shifts: Shift[];
  selectedIds: string[];
  onShiftClick: (s: Shift) => void;
  bind: ReturnType<typeof useShiftHover>['bind'];
}) {
  // Shifts that start together (or, sorted by name, share a name) share one
  // row of chips, so a busy day of task slots stays short.
  const byName = sort !== 'time';
  const groups = new Map<string, Shift[]>();
  for (const s of [...shifts].sort((a, b) => (a.startTime + a.endTime).localeCompare(b.startTime + b.endTime) || (a.title ?? '').localeCompare(b.title ?? ''))) {
    const key = byName ? (s.title ?? 'Shift') : s.startTime.slice(0, 5);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const ordered = [...groups.entries()];
  if (byName) ordered.sort(([a], [b]) => (sort === 'az' ? 1 : -1) * a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return (
    <div>
      <p className="text-[9px] uppercase tracking-wider text-gray-400 font-medium px-0.5 mb-1">{label}</p>
      <div className="flex flex-col gap-1">
        {ordered.map(([key, group]) => (
          <div key={key} className="rounded-md border border-gray-100 bg-white/70 px-1 py-1">
            <p className="px-0.5 text-[9.5px] font-semibold text-gray-500 tabular-nums truncate">{byName ? key : formatTime(group[0].startTime)}</p>
            <div className="mt-0.5 flex flex-wrap gap-0.5">
              {group.map(shift => {
                const color = shift.color ?? '#6366f1';
                const have = shift.assignedEmployeeIds?.length ?? shift.assignments.length;
                const need = shift.minStaff ?? 1;
                return (
                  <button key={shift.id} onClick={() => onShiftClick(shift)} {...bind(shift)}
                    aria-label={`${shift.title ?? 'Shift'}, ${have} of ${need} staffed`}
                    className={cn('max-w-full truncate rounded px-1 py-px text-left text-[10px] leading-tight',
                      selectedIds.includes(shift.id) && 'ring-2 ring-indigo-500',
                      have < need && 'border border-dashed border-amber-400')}
                    style={{ backgroundColor: `${color}26`, color: '#1f2937' }}>
                    <span className="inline-block h-1.5 w-1.5 rounded-full align-middle mr-0.5" style={{ backgroundColor: color }} />
                    {byName
                      ? <>{short(shift.startTime)}–{short(shift.endTime)}</>
                      : <>{shift.title ?? 'Shift'}<span className="ml-0.5 text-gray-400">–{short(shift.endTime)}</span></>}
                    {need > 1 || have < need ? <span className={have < need ? 'ml-0.5 text-amber-700' : 'ml-0.5 text-gray-500'}>{have}/{need}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const short = (t: string) => formatTime(t).replace(':00', '').replace(' ', '').toLowerCase();
