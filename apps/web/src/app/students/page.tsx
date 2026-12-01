'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Zap, X, Loader2, GraduationCap, AlertTriangle } from 'lucide-react';
import { Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { AuthGuard } from '@/components/auth/auth-guard';
import { Button } from '@/components/ui/button';
import { AutoScheduleModal } from '@/components/calendar/auto-schedule-modal';
import { useAppStore } from '@/store';
import { useAuth } from '@/context/auth-context';
import { useOrgData } from '@/lib/org-data';
import { getWeekSchedule, setShiftAssignments } from '@/lib/db';
import { loadSchedulingContext } from '@/lib/scheduling';
import { addDaysISO, parseISODate, todayISO, weekRange } from '@/lib/dates';
import {
  canDoTask, checkAssignment, hoursTarget, ruleValue, staffTarget, taskOf, workHours, worstSeverity,
  type EngineContext, type EngineEmployee, type EngineShift,
} from '@/lib/rule-engine';
import { cn } from '@/lib/utils';

// For supervisors (and admins): every student worker's week at a glance,
// hours against their target and cap, open slots students can take, and
// Auto-Schedule for students only. The database only lets supervisors add or
// remove students.
export default function StudentsPage() {
  return <AuthGuard requiredRole="supervisor"><StudentWorkers /></AuthGuard>;
}

const fmtH = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));
const time = (t: string) => {
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'a' : 'p'}`;
};

function StudentWorkers() {
  const { addToast } = useAppStore();
  const { profile } = useAuth();
  const { workerTypes } = useOrgData();
  const [base, setBase] = useState(todayISO());
  const [ctx, setCtx] = useState<EngineContext | null>(null);
  const [students, setStudents] = useState<EngineEmployee[]>([]);
  const [published, setPublished] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [showAuto, setShowAuto] = useState(false);
  const [tick, setTick] = useState(0);
  const [openLimit, setOpenLimit] = useState(25);

  const week = weekRange(base);
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(week.start, i));
  const studentType = workerTypes.find(w => w.name.toLowerCase().startsWith('student'))?.id;

  useEffect(() => {
    if (!profile?.orgId || !studentType) return;
    setCtx(null); setError('');
    Promise.all([loadSchedulingContext(profile.orgId, week.start, week.end), getWeekSchedule(profile.orgId, week.start)])
      .then(([{ ctx, engineEmployees }, sched]) => {
        setCtx(ctx);
        setStudents(engineEmployees.filter(e => e.workerTypeId === studentType && e.isActive !== false)
          .sort((a, b) => a.firstName.localeCompare(b.firstName)));
        setPublished(sched?.status === 'published');
      })
      .catch(e => setError(e?.message ?? 'Could not load the schedule.'));
  }, [profile?.orgId, week.start, studentType, tick]);

  const inWeek = (s: EngineShift) => s.date >= week.start && s.date <= week.end;

  const rows = useMemo(() => {
    if (!ctx) return [];
    return students.map(st => {
      const shifts = ctx.shifts.filter(s => inWeek(s) && s.assignedEmployeeIds.includes(st.id))
        .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
      const hours = shifts.reduce((a, s) => a + workHours(ctx, s), 0);
      const caps = ctx.rules.filter(r => r.isEnabled && r.ruleType === 'MAX_HOURS_WEEK'
        && (!r.scopeWorkerTypes?.length || r.scopeWorkerTypes.includes(st.workerTypeId ?? '')));
      const cap = caps.length ? Math.min(...caps.map(ruleValue)) : null;
      return { st, shifts, hours, target: hoursTarget(st, ctx.rules), cap };
    });
  }, [ctx, students, week.start]);

  // Under-staffed slots this week that at least one student may do.
  const open = useMemo(() => {
    if (!ctx) return [];
    return ctx.shifts
      .filter(s => inWeek(s) && s.date >= todayISO() && s.assignedEmployeeIds.length < staffTarget(s, ctx.rules)
        && !taskOf(ctx, s)?.isBreak && students.some(st => canDoTask(taskOf(ctx, s), st)))
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  }, [ctx, students, week.start]);

  async function save(shift: EngineShift, ids: string[], names: string[], toast: string, key: string) {
    setBusy(key);
    try {
      await setShiftAssignments(shift.id, ids, names, shift.minStaff ?? 1);
      addToast({ type: 'success', title: toast });
      setTick(t => t + 1);
    } catch (e: any) {
      addToast({ type: 'error', title: 'Could not update the shift', message: e?.message });
    } finally {
      setBusy(null);
    }
  }

  function remove(shift: EngineShift, st: EngineEmployee) {
    const i = shift.assignedEmployeeIds.indexOf(st.id);
    save(shift, shift.assignedEmployeeIds.filter((_, j) => j !== i), (shift.assignedEmployeeNames ?? []).filter((_, j) => j !== i),
      `${st.firstName} removed from ${shift.title ?? 'the shift'}`, `${shift.id}:${st.id}`);
  }

  function assign(shift: EngineShift, st: EngineEmployee) {
    save(shift, [...shift.assignedEmployeeIds, st.id], [...(shift.assignedEmployeeNames ?? []), `${st.firstName} ${st.lastName}`.trim()],
      `${st.firstName} assigned to ${shift.title ?? 'the shift'}`, shift.id);
  }

  const weekLabel = `${format(parseISODate(week.start), 'MMM d')} – ${format(parseISODate(week.end), 'MMM d, yyyy')}`;

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <Topbar title="Student Workers" subtitle={`${weekLabel}${published === null ? '' : published ? ' · Published' : ' · Draft — students can’t see it yet'}`}
          actions={<Button variant="ai" size="sm" leftIcon={<Zap size={13} />} className="text-xs" onClick={() => setShowAuto(true)} disabled={!ctx}>
            Auto-Schedule students
          </Button>} />

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="icon-sm" aria-label="Previous week" onClick={() => setBase(addDaysISO(week.start, -7))}><ChevronLeft size={14} /></Button>
            <Button variant="secondary" size="sm" className="text-xs" onClick={() => setBase(todayISO())}>This week</Button>
            <Button variant="secondary" size="icon-sm" aria-label="Next week" onClick={() => setBase(addDaysISO(week.start, 7))}><ChevronRight size={14} /></Button>
            <h2 className="ml-2 text-sm font-semibold text-gray-900">{weekLabel}</h2>
          </div>

          {!studentType && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              There is no &ldquo;Student&rdquo; worker type. An admin can add it under Settings → Worker Types and set it on each student.
            </p>
          )}
          {error && <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
          {!ctx && !error && studentType && (
            <div className="flex justify-center py-16"><Loader2 className="animate-spin text-indigo-500" size={22} /></div>
          )}

          {ctx && (
            <>
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
                  {students.length} student worker{students.length === 1 ? '' : 's'}
                </h3>
                {students.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
                    No active employees have the Student worker type yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {rows.map(({ st, shifts, hours, target, cap }) => {
                      const limit = cap ?? target ?? 20;
                      const pct = Math.min(100, (hours / Math.max(limit, 1)) * 100);
                      return (
                        <div key={st.id} className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
                          <div className="flex flex-wrap items-center gap-3 mb-2.5">
                            <div className="flex items-center gap-2 min-w-[160px] flex-1">
                              <GraduationCap size={15} className="text-indigo-500 shrink-0" />
                              <p className="text-sm font-semibold text-gray-900">{st.firstName} {st.lastName}</p>
                            </div>
                            <div className="flex items-center gap-2 w-full sm:w-64">
                              <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                                <div className={cn('h-full rounded-full', cap !== null && hours > cap ? 'bg-red-500' : target !== null && hours < target ? 'bg-amber-400' : 'bg-green-500')}
                                  style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs font-semibold tabular-nums text-gray-800 whitespace-nowrap">
                                {fmtH(hours)}h{cap !== null ? ` / ${cap} max` : target !== null ? ` / ${target}` : ''}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-7 gap-1.5">
                            {days.map(d => {
                              const mine = shifts.filter(s => s.date === d);
                              return (
                                <div key={d} className={cn('rounded-lg p-1.5 min-h-[44px]', mine.length ? 'bg-indigo-50/60' : 'bg-gray-50', !mine.length && 'hidden sm:block')}>
                                  <p className="text-[10px] font-semibold text-gray-500">{format(parseISODate(d), 'EEE d')}</p>
                                  {mine.map(s => (
                                    <div key={s.id} className="group mt-0.5 flex items-start gap-1 text-[11px] leading-tight text-gray-700">
                                      <span className="flex-1 min-w-0">
                                        <span className="font-medium">{time(s.startTime)}–{time(s.endTime)}</span>{' '}
                                        <span className="text-gray-500 break-words">{s.title ?? 'Shift'}</span>
                                      </span>
                                      <button onClick={() => remove(s, st)} disabled={busy !== null} aria-label={`Remove ${st.firstName} from ${s.title ?? 'shift'} ${s.date} ${s.startTime.slice(0, 5)}`}
                                        className="shrink-0 rounded p-0.5 text-gray-300 hover:text-red-600 hover:bg-red-50 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">
                                        {busy === `${s.id}:${st.id}` ? <Loader2 size={10} className="animate-spin" /> : <X size={10} />}
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Open slots students can take ({open.length})</h3>
                  <Link href="/time-off" className="text-xs font-medium text-indigo-600 hover:underline">Time off &amp; give-aways →</Link>
                </div>
                {open.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
                    Every slot students can work this week is staffed.
                  </p>
                ) : (
                  <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                    {open.slice(0, openLimit).map(s => {
                      const choices = students.map(st => ({ st, level: worstSeverity(checkAssignment(s, st, ctx)) }));
                      return (
                        <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                          <div className="flex-1 min-w-[180px]">
                            <p className="text-sm text-gray-900">{s.title ?? 'Shift'}</p>
                            <p className="text-xs text-gray-500">{format(parseISODate(s.date), 'EEE MMM d')} · {time(s.startTime)}–{time(s.endTime)} · needs {staffTarget(s, ctx.rules) - s.assignedEmployeeIds.length}</p>
                          </div>
                          {busy === s.id ? <Loader2 size={14} className="animate-spin text-indigo-500" /> : (
                            <select value="" disabled={busy !== null} aria-label={`Assign a student to ${s.title ?? 'shift'} ${s.date} ${s.startTime.slice(0, 5)}`}
                              onChange={e => { const c = choices.find(x => x.st.id === e.target.value); if (c) assign(s, c.st); }}
                              className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs">
                              <option value="">Assign a student…</option>
                              {choices.map(({ st, level }) => (
                                <option key={st.id} value={st.id} disabled={level === 'block'}>
                                  {st.firstName} {st.lastName}{level === 'block' ? ' — not possible' : level === 'warn' ? ' — has warnings' : ''}
                                </option>
                              ))}
                            </select>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {open.length > openLimit && (
                  <button onClick={() => setOpenLimit(l => l + 50)} className="mt-2 text-xs font-medium text-indigo-600 hover:underline">Show more</button>
                )}
                {published === false && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-700">
                    <AlertTriangle size={12} /> This week isn&apos;t published yet, so students won&apos;t see changes until an admin publishes it.
                  </p>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {showAuto && (
        <AutoScheduleModal weekStart={week.start} weekEnd={week.end} weekLabel={weekLabel} scope="students"
          onClose={() => setShowAuto(false)}
          onApplied={() => {
            setShowAuto(false);
            setTick(t => t + 1);
            addToast({ type: 'success', title: 'Student schedule saved' });
          }} />
      )}
    </div>
  );
}
