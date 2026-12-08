'use client';

import { useEffect, useState } from 'react';
import { Portal } from '@/components/ui/portal';
import { X, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Shift } from '@/types';
import { useOrgData } from '@/lib/org-data';
import { addDaysISO, parseISODate, todayISO } from '@/lib/dates';
import { ColorField } from '@/components/ui/color-field';
import { MAX_REPEATS, repeatDates } from '@/lib/recurrence';
import { format } from 'date-fns';

interface NewShiftModalProps {
  defaultDate?: string;
  // `dates`: every date of a repeating shift (first one included); absent for a one-off.
  onSave: (shift: Omit<Shift, 'id' | 'orgId' | 'assignments' | 'metadata' | 'createdAt' | 'startDatetime' | 'endDatetime' | 'durationHours' | 'crossesMidnight'>, dates?: string[]) => void;
  onClose: () => void;
}

const SHIFT_TYPES = [
  { value: 'fixed',     label: 'Fixed',    desc: 'Set start and end times' },
  { value: 'open',      label: 'Open',     desc: 'Available for self-pickup' },
  { value: 'overnight', label: 'Overnight',desc: 'Crosses midnight' },
  { value: 'split',     label: 'Split',    desc: 'Two segments in one day' },
];

const WEEKDAY_LETTERS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const inputCls = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors';

export function NewShiftModal({ defaultDate, onSave, onClose }: NewShiftModalProps) {
  const { departments, locations, taskTypes } = useOrgData();
  const today = todayISO();

  const [form, setForm] = useState({
    title:        '',
    date:         defaultDate ?? today,
    startTime:    '07:00',
    endTime:      '15:00',
    shiftType:    'fixed' as Shift['shiftType'],
    departmentId: '',
    roleId:       '',
    locationId:   locations.length === 1 ? locations[0].id : '',
    minStaff:     '1',
    maxStaff:     '',
    isOpen:       false,
    notes:        '',
    color:        '#6366f1',
    taskTypeId:   '',
  });

  // Repeat: every N weeks on chosen weekdays until an end date (six months by default).
  const [repeat, setRepeat] = useState(false);
  const [everyWeeks, setEveryWeeks] = useState(1);
  const [weekdays, setWeekdays] = useState<number[]>([parseISODate(defaultDate ?? today).getDay()]);
  const [until, setUntil] = useState(addDaysISO(defaultDate ?? today, 182));
  // A rare run (e.g. a one-week event): every day, or chosen weekdays, from
  // the shift's date to `rangeEnd`. Saved as one series marked as an event.
  const [eventRange, setEventRange] = useState(false);
  const [rangeEnd, setRangeEnd] = useState(addDaysISO(defaultDate ?? today, 6));
  const [rangeEveryDay, setRangeEveryDay] = useState(true);
  const dates = eventRange && form.date
    ? repeatDates(form.date, { everyWeeks: 1, weekdays: rangeEveryDay ? [0, 1, 2, 3, 4, 5, 6] : weekdays, until: rangeEnd })
    : repeat && form.date ? repeatDates(form.date, { everyWeeks, weekdays, until }) : [];
  const multi = repeat || eventRange;
  // A single chosen weekday follows the date while it hasn't been changed by hand.
  useEffect(() => {
    if (form.date && weekdays.length === 1) setWeekdays([parseISODate(form.date).getDay()]);
  }, [form.date]);

  function pickTask(id: string) {
    const task = taskTypes.find(t => t.id === id);
    const previous = taskTypes.find(t => t.id === form.taskTypeId);
    setForm(prev => ({
      ...prev, taskTypeId: id,
      color: task?.color ?? prev.color,
      title: task && (!prev.title || prev.title === previous?.name) ? task.name : prev.title,
    }));
  }

  function update(key: string, value: string | boolean) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  function handleSave() {
    const dept = departments.find(d => d.id === form.departmentId);
    const loc  = locations.find(l => l.id === form.locationId);
    onSave({
      templateId:   undefined,
      departmentId: form.departmentId || undefined,
      roleId:       form.roleId       || undefined,
      locationId:   form.locationId   || undefined,
      date:         form.date,
      startTime:    form.startTime + ':00',
      endTime:      form.endTime   + ':00',
      breakMinutes: 0,
      shiftType:    form.shiftType,
      status:       form.isOpen ? 'open' : 'scheduled',
      isOpen:       form.isOpen,
      minStaff:     Number(form.minStaff) || 1,
      maxStaff:     form.maxStaff ? Number(form.maxStaff) : undefined,
      requiredSkills: [],
      requiredCerts:  [],
      title:          form.title || undefined,
      notes:          form.notes || undefined,
      color:          form.color,
      taskTypeId:     form.taskTypeId || undefined,
      department:     dept ? { id: dept.id, name: dept.name, color: dept.color, orgId: dept.orgId, isActive: true } : undefined,
      location:       loc  ? { id: loc.id,  name: loc.name,  orgId: loc.orgId, isActive: true } : undefined,
      isEvent:        eventRange || undefined,
    }, multi ? dates : undefined);
    onClose();
  }

  const isValid = form.date && form.startTime && form.endTime && (!multi || dates.length > 0);

  return (
    <Portal>
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-label="New shift" className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: form.color + '20' }}>
              <Plus size={16} style={{ color: form.color }} />
            </div>
            <h2 className="text-base font-bold text-gray-900">New Shift</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded-lg text-gray-500 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto max-h-[65vh]">
          {/* Shift type */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-2">Shift Type</label>
            <div className="grid grid-cols-2 gap-2">
              {SHIFT_TYPES.map(t => (
                <button key={t.value} onClick={() => {
                  update('shiftType', t.value);
                  if (t.value === 'open') update('isOpen', true);
                  else update('isOpen', false);
                }}
                  className={cn(
                    'text-left rounded-lg border px-3 py-2 transition-all',
                    form.shiftType === t.value
                      ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-400'
                      : 'border-gray-200 hover:border-gray-300'
                  )}
                >
                  <p className="text-xs font-semibold text-gray-900">{t.label}</p>
                  <p className="text-[10px] text-gray-500">{t.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Shift Title</label>
            <input type="text" value={form.title} onChange={e => update('title', e.target.value)}
              placeholder="e.g. Morning Shift, Day Nurse, Cashier..." className={inputCls} autoFocus />
          </div>

          {taskTypes.length > 0 && (
            <div>
              <label htmlFor="new-shift-task" className="block text-xs font-semibold text-gray-700 mb-1.5">Task</label>
              <select id="new-shift-task" value={form.taskTypeId} onChange={e => pickTask(e.target.value)} className={inputCls}>
                <option value="">No task (anyone)</option>
                {taskTypes.map(t => <option key={t.id} value={t.id}>{t.name}{t.isBreak ? ' (break)' : ''}</option>)}
              </select>
            </div>
          )}

          {/* Date + Times */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Date *</label>
              <input type="date" value={form.date} onChange={e => update('date', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Start *</label>
              <input type="time" value={form.startTime} onChange={e => update('startTime', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">End *</label>
              <input type="time" value={form.endTime} onChange={e => update('endTime', e.target.value)} className={inputCls} />
            </div>
          </div>

          {/* Repeat */}
          <div className="rounded-lg border border-gray-200 p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
              <input type="checkbox" checked={repeat} onChange={e => { setRepeat(e.target.checked); if (e.target.checked) setEventRange(false); }} className="h-4 w-4 rounded border-gray-300 text-indigo-600" />
              Repeat this shift
            </label>
            {repeat && (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                  <span>Every</span>
                  <select value={everyWeeks} onChange={e => setEveryWeeks(Number(e.target.value))} aria-label="Repeat every"
                    className="rounded-md border border-gray-200 px-2 py-1 text-xs">
                    <option value={1}>week</option>
                    <option value={2}>2 weeks (every other week)</option>
                    <option value={3}>3 weeks</option>
                    <option value={4}>4 weeks</option>
                  </select>
                  <span>on</span>
                  <div className="flex gap-1">
                    {WEEKDAY_LETTERS.map((l, d) => (
                      <button key={d} type="button" aria-pressed={weekdays.includes(d)}
                        onClick={() => setWeekdays(w => w.includes(d) ? w.filter(x => x !== d) : [...w, d])}
                        className={cn('h-7 w-7 rounded-md border text-[11px] font-semibold',
                          weekdays.includes(d) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-200 text-gray-500')}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                  <label htmlFor="repeat-until">Until</label>
                  <input id="repeat-until" type="date" value={until} min={form.date} onChange={e => setUntil(e.target.value)}
                    className="rounded-md border border-gray-200 px-2 py-1 text-xs" />
                  <span className="text-gray-500">·</span>
                  {[1, 3, 6].map(m => (
                    <button key={m} type="button" onClick={() => setUntil(addDaysISO(form.date, Math.round(m * 30.4)))}
                      className="text-indigo-600 hover:underline">{m} month{m > 1 ? 's' : ''}</button>
                  ))}
                </div>
                <p className={cn('text-[11px]', dates.length ? 'text-gray-500' : 'text-red-600')}>
                  {dates.length
                    ? <>{dates.length} shift{dates.length === 1 ? '' : 's'}: {dates.slice(0, 4).map(d => format(parseISODate(d), 'EEE MMM d')).join(', ')}{dates.length > 4 ? ` … ${format(parseISODate(dates[dates.length - 1]), 'EEE MMM d, yyyy')}` : ''}{dates.length >= MAX_REPEATS ? ` (limit ${MAX_REPEATS})` : ''}</>
                    : 'No dates match. Pick a weekday on or after the start date.'}
                </p>
              </>
            )}
          </div>

          {/* Rare run / event */}
          <div className="rounded-lg border border-gray-200 p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
              <input type="checkbox" checked={eventRange} onChange={e => { setEventRange(e.target.checked); if (e.target.checked) setRepeat(false); }} className="h-4 w-4 rounded border-gray-300 text-indigo-600" />
              Runs for a date range (rare shift or event)
            </label>
            {eventRange && (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                  <span>From the date above to</span>
                  <input type="date" value={rangeEnd} min={form.date} onChange={e => setRangeEnd(e.target.value)} aria-label="Last day"
                    className="rounded-md border border-gray-200 px-2 py-1 text-xs" />
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                  <label className="flex items-center gap-1.5"><input type="radio" checked={rangeEveryDay} onChange={() => setRangeEveryDay(true)} /> Every day</label>
                  <label className="flex items-center gap-1.5"><input type="radio" checked={!rangeEveryDay} onChange={() => setRangeEveryDay(false)} /> Only on</label>
                  {!rangeEveryDay && (
                    <div className="flex gap-1">
                      {WEEKDAY_LETTERS.map((l, d) => (
                        <button key={d} type="button" aria-pressed={weekdays.includes(d)}
                          onClick={() => setWeekdays(w => w.includes(d) ? w.filter(x => x !== d) : [...w, d])}
                          className={cn('h-7 w-7 rounded-md border text-[11px] font-semibold',
                            weekdays.includes(d) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-200 text-gray-500')}>
                          {l}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <p className={cn('text-[11px]', dates.length ? 'text-gray-500' : 'text-red-600')}>
                  {dates.length
                    ? <>{dates.length} shift{dates.length === 1 ? '' : 's'}, marked as an event and editable together.</>
                    : 'No dates match. Check the last day and weekdays.'}
                </p>
              </>
            )}
          </div>

          {/* Dept + Location */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Department</label>
              <select value={form.departmentId} onChange={e => update('departmentId', e.target.value)} className={inputCls}>
                <option value="">No department</option>
                {departments.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Location</label>
              <select value={form.locationId} onChange={e => update('locationId', e.target.value)} className={inputCls}>
                <option value="">No location</option>
                {locations.map(l => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Min staff */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Min Staff Needed</label>
              <input type="number" min="1" max="100" value={form.minStaff}
                onChange={e => update('minStaff', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Max Staff (optional)</label>
              <input type="number" min="1" max="100" value={form.maxStaff}
                onChange={e => update('maxStaff', e.target.value)} placeholder="No limit" className={inputCls} />
            </div>
          </div>

          {/* Color */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-2">Color</label>
            <ColorField value={form.color} onChange={c => update('color', c)} />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Notes (optional)</label>
            <textarea value={form.notes} onChange={e => update('notes', e.target.value)}
              rows={2} placeholder="Any special instructions for this shift…"
              className={cn(inputCls, 'resize-none')} />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50/50 rounded-b-2xl">
          <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={!isValid}
            leftIcon={<Plus size={13} />}>
            {multi && dates.length > 1 ? `Create ${dates.length} Shifts` : 'Create Shift'}
          </Button>
        </div>
      </div>
    </div>
    </Portal>
  );
}
