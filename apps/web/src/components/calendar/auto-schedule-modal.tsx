'use client';

import { useEffect, useState } from 'react';
import { Zap, AlertTriangle, CheckCircle2, Loader2, Briefcase } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/auth-context';
import { useOrgData } from '@/lib/org-data';
import { createShifts, createTaskType, deleteShifts, setManyShiftAssignments } from '@/lib/db';
import { loadSchedulingContext } from '@/lib/scheduling';
import { addDaysISO } from '@/lib/dates';
import {
  autoFill, canDoTask, hasRegularHours, hoursTarget, staffTarget, taskOf, workHours,
  type AutoFillResult, type EngineContext, type EngineEmployee, type EngineShift,
} from '@/lib/rule-engine';
import { cn } from '@/lib/utils';

interface Props {
  weekStart: string;
  weekEnd: string;
  weekLabel: string;
  // 'students': only student workers are assigned or cleared (supervisors),
  // and no off-desk blocks are added.
  scope?: 'all' | 'students';
  onClose: () => void;
  onApplied: () => void;
}

const OFF_DESK = 'Off-desk work';
const LUNCH = 'Lunch';

interface HoursRow { id: string; name: string; group: string; hours: number; target: number | null; regular: boolean }

// Fills every under-staffed shift in the week with the rule engine, tops up
// people with a regular shift with lunch and off-desk work, shows a preview,
// and saves only when the admin confirms.
export function AutoScheduleModal({ weekStart, weekEnd, weekLabel, scope = 'all', onClose, onApplied }: Props) {
  const { profile } = useAuth();
  const { workerTypes } = useOrgData();
  const [startOver, setStartOver] = useState(false);
  const [plan, setPlan]       = useState<AutoFillResult | null>(null);
  const [base, setBase]       = useState<{ ctx: EngineContext; employees: EngineEmployee[] } | null>(null);
  const [cleared, setCleared] = useState<{ remove: string[]; reset: EngineShift[] }>({ remove: [], reset: [] });
  const [hours, setHours]     = useState<HoursRow[]>([]);
  const [error, setError]     = useState('');
  const [applying, setApplying] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const studentType = workerTypes.find(w => w.name.toLowerCase().startsWith('student'))?.id;
  const typeName = (id?: string | null) => workerTypes.find(w => w.id === id)?.name ?? 'Other';
  const dates = Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i)).filter(d => d <= weekEnd);

  useEffect(() => {
    if (!profile?.orgId) return;
    loadSchedulingContext(profile.orgId, weekStart, weekEnd)
      .then(({ ctx, engineEmployees }) => setBase({
        ctx,
        employees: scope === 'students' ? engineEmployees.filter(e => e.workerTypeId && e.workerTypeId === studentType) : engineEmployees,
      }))
      .catch(e => setError(e?.message ?? 'Could not load the schedule.'));
  }, [profile?.orgId, weekStart, weekEnd, scope, studentType]);

  // Re-plan whenever the inputs or "start over" change.
  useEffect(() => {
    if (!base) return;
    const { ctx, employees } = base;
    const taskId = (name: string) => ctx.taskTypes?.find(t => t.name === name)?.id ?? null;
    // Off-desk and lunch blocks made by an earlier run.
    const fillerTasks = [taskId(OFF_DESK), taskId(LUNCH)];
    const isFiller = (s: EngineShift) =>
      (s.title === OFF_DESK || s.title === LUNCH) && (!s.taskTypeId || fillerTasks.includes(s.taskTypeId));
    const inWeek = (s: EngineShift) => s.date >= weekStart && s.date <= weekEnd;
    const ours = new Set(employees.map(e => e.id));

    // Starting over plans against the week with this run's people taken off.
    let shifts = ctx.shifts.map(s => ({ ...s, assignedEmployeeIds: [...s.assignedEmployeeIds], assignedEmployeeNames: [...(s.assignedEmployeeNames ?? [])] }));
    const remove: string[] = [];
    const reset: EngineShift[] = [];
    if (startOver) {
      shifts = shifts.filter(s => {
        if (inWeek(s) && scope === 'all' && isFiller(s)) { remove.push(s.id); return false; }
        return true;
      });
      for (const s of shifts) {
        if (!inWeek(s)) continue;
        const keep = s.assignedEmployeeIds.map((id, i) => [id, s.assignedEmployeeNames?.[i] ?? ''] as const).filter(([id]) => !ours.has(id));
        if (keep.length !== s.assignedEmployeeIds.length) {
          s.assignedEmployeeIds = keep.map(k => k[0]);
          s.assignedEmployeeNames = keep.map(k => k[1]);
          reset.push(s);
        }
      }
    }
    const work: EngineContext = { ...ctx, shifts };
    const targets = shifts.filter(s => inWeek(s) && !isFiller(s) && s.assignedEmployeeIds.length < staffTarget(s, ctx.rules)
      // Students only: skip slots no student may work (e.g. staff-only tasks).
      && (scope === 'all' || employees.some(e => canDoTask(taskOf(ctx, s), e))));
    const result = autoFill(targets, employees, work, scope === 'all'
      ? { fillDates: dates, offDeskTaskId: taskId(OFF_DESK), lunchTaskId: taskId(LUNCH) }
      : {});
    setPlan(result);
    setCleared({ remove, reset });

    // Paid hours per person once the plan is saved.
    const changed = new Map(result.changes.map(c => [c.shiftId, c.employeeIds]));
    const totals = new Map<string, number>();
    for (const s of [...shifts, ...result.created]) {
      if (!inWeek(s)) continue;
      for (const id of changed.get(s.id) ?? s.assignedEmployeeIds) totals.set(id, (totals.get(id) ?? 0) + workHours(work, s));
    }
    setHours(employees.filter(e => e.isActive !== false).map(e => ({
      id: e.id, name: `${e.firstName} ${e.lastName}`.trim(), group: typeName(e.workerTypeId),
      hours: totals.get(e.id) ?? 0, target: hoursTarget(e, ctx.rules), regular: hasRegularHours(e),
    })).sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name)));
  }, [base, startOver]);

  async function apply() {
    if (!plan || !base || !profile?.orgId) return;
    setApplying(true); setError('');
    try {
      // Tasks for the generated blocks, created the first time they're needed.
      const taskId = async (name: string, isBreak: boolean) => base.ctx.taskTypes?.find(t => t.name === name)?.id
        ?? (await createTaskType(profile.orgId!, { name, color: isBreak ? '#fbbf24' : '#94a3b8', isBreak, allowedWorkerTypeIds: [], allowedEmployeeIds: [] })).id;
      const offId = plan.created.some(s => s.title === OFF_DESK) ? await taskId(OFF_DESK, false) : null;
      const lunchId = plan.created.some(s => s.title === LUNCH) ? await taskId(LUNCH, true) : null;

      await deleteShifts(cleared.remove);
      const changedIds = new Set(plan.changes.map(c => c.shiftId));
      await setManyShiftAssignments([
        ...cleared.reset.filter(s => !changedIds.has(s.id)).map(s => ({ shiftId: s.id, employeeIds: s.assignedEmployeeIds, employeeNames: s.assignedEmployeeNames ?? [], minStaff: s.minStaff ?? 1 })),
        ...plan.changes.map(c => ({ ...c, minStaff: base.ctx.shifts.find(s => s.id === c.shiftId)?.minStaff ?? 1 })),
      ]);
      await createShifts(plan.created.map(s => ({
        orgId: profile.orgId, title: s.title, date: s.date, startTime: s.startTime, endTime: s.endTime,
        taskTypeId: s.title === LUNCH ? lunchId : offId,
        color: s.title === LUNCH ? '#fbbf24' : '#94a3b8',
        shiftType: 'fixed', status: 'scheduled', isOpen: false, minStaff: 1,
        assignedEmployeeIds: s.assignedEmployeeIds, assignedEmployeeNames: s.assignedEmployeeNames,
      })));
      onApplied();
    } catch (e: any) {
      setError(e?.message ?? 'Saving failed part-way. Reload to see what was saved.');
      setApplying(false);
    }
  }

  const work = plan ? plan.changes.length + plan.created.length + cleared.remove.length + cleared.reset.length : 0;
  const nothingToDo = plan && work === 0 && plan.unfilled.length === 0;
  const fillers = plan?.created.filter(s => s.title === OFF_DESK).length ?? 0;
  const lunches = plan?.created.filter(s => s.title === LUNCH).length ?? 0;

  return (
    <Modal title={scope === 'students' ? 'Auto-Schedule students' : 'Auto-Schedule'} subtitle={weekLabel} onClose={onClose} size="xl"
      footer={<>
        <Button variant="secondary" size="sm" onClick={onClose}>{work ? 'Cancel' : 'Close'}</Button>
        {plan && work > 0 && (
          <Button variant="ai" size="sm" leftIcon={<Zap size={13} />} onClick={apply} loading={applying}>
            Save schedule
          </Button>
        )}
      </>}>
      {error && <p className="mb-3 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
      <label className="mb-4 flex items-start gap-2.5 rounded-lg border border-gray-200 px-3 py-2.5 text-sm text-gray-700">
        <input type="checkbox" checked={startOver} onChange={e => setStartOver(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600" />
        <span>
          <span className="font-medium">Start over</span>
          <span className="block text-xs text-gray-500">
            {scope === 'students'
              ? 'Take every student off this week’s shifts first, then plan the students again.'
              : 'Clear this week’s assignments and off-desk blocks first, then plan the whole week again.'}
          </span>
        </span>
      </label>
      {!plan && !error && (
        <div className="flex flex-col items-center py-10 text-sm text-gray-500 gap-3">
          <Loader2 className="animate-spin text-indigo-500" size={22} />
          Checking regular shifts, availability, time off, and your rules…
        </div>
      )}
      {nothingToDo && (
        <div className="flex flex-col items-center py-8 text-center">
          <CheckCircle2 className="text-green-500 mb-2" size={26} />
          <p className="text-sm font-medium text-gray-900">Every shift this week is fully staffed.</p>
        </div>
      )}
      {plan && !nothingToDo && (
        <div className="space-y-5">
          <p className="text-xs text-gray-500">
            Only people allowed to do each task are picked, and staff only inside their regular shift. Students under
            their weekly target go first. People keep continuous blocks, usual people are preferred, and breaks go to
            whoever works through them. Hard rules are never broken.
            {scope === 'all' && (fillers + lunches > 0) && <> Regular shifts are completed with {lunches} lunch{lunches === 1 ? '' : 'es'} and {fillers} off-desk block{fillers === 1 ? '' : 's'}.</>}
          </p>

          {hours.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Hours this week, after saving</h3>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {hours.map(h => {
                  const short = h.target !== null && h.hours < h.target - 0.01;
                  const over = h.target !== null && h.hours > h.target + 0.01 && !h.regular;
                  return (
                    <div key={h.id} className="flex items-center gap-2 rounded-lg bg-gray-50 px-2.5 py-1.5 text-xs">
                      {h.regular && <Briefcase size={11} className="text-gray-400 shrink-0" aria-label="Regular shift" />}
                      <span className="flex-1 truncate text-gray-800">{h.name} <span className="text-gray-400">· {h.group}</span></span>
                      <span className={cn('font-semibold tabular-nums', short ? 'text-amber-600' : over ? 'text-red-600' : 'text-gray-900')}>
                        {h.hours.toFixed(h.hours % 1 ? 2 : 0)}h{h.target !== null ? ` / ${h.target}` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
              {hours.some(h => h.target !== null && h.hours < h.target - 0.01) && (
                <p className="mt-2 text-[11px] text-amber-700">
                  Amber: below target. For staff, check their regular shift (Employees → Regular shift); for students,
                  their availability or the week&apos;s open slots.
                </p>
              )}
            </section>
          )}

          {plan.changes.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
                Will assign {plan.assignedCount} {plan.assignedCount === 1 ? 'spot' : 'spots'}
              </h3>
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {(showAll ? plan.changes : plan.changes.slice(0, LIST_LIMIT)).map(c => {
                  const s = base!.ctx.shifts.find(x => x.id === c.shiftId);
                  const names = new Map(base!.employees.map(e => [e.id, `${e.firstName} ${e.lastName}`.trim()]));
                  return (
                    <li key={c.shiftId} className="px-3 py-2 text-sm flex items-start gap-2">
                      <CheckCircle2 size={14} className="text-green-500 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-gray-900">{s ? `${s.title || 'Shift'} · ${fmtDay(s.date)} ${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}` : 'Shift'}</p>
                        <p className="text-xs text-gray-500">{c.added.map(id => names.get(id) ?? 'Employee').join(', ')}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {!showAll && plan.changes.length > LIST_LIMIT && (
                <button onClick={() => setShowAll(true)} className="mt-2 text-xs font-medium text-indigo-600 hover:underline">
                  Show all {plan.changes.length}
                </button>
              )}
            </section>
          )}
          {plan.unfilled.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Can&apos;t fill</h3>
              <ul className="divide-y divide-gray-100 rounded-lg border border-amber-200 bg-amber-50/40">
                {plan.unfilled.map(u => (
                  <li key={u.shiftId} className="px-3 py-2 text-sm flex items-start gap-2">
                    <AlertTriangle size={14} className="text-amber-500 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-gray-900">{u.label} <span className="text-amber-700">· needs {u.missing} more</span></p>
                      <p className="text-xs text-gray-500">{u.reason}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

const LIST_LIMIT = 60;

function fmtDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
