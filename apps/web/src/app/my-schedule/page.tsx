'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addWeeks, subWeeks, format } from 'date-fns';
import { ChevronLeft, ChevronRight, Zap, LogOut, Clock, MapPin, Users, Plane, CalendarCog, AlertCircle } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import {
  getShifts, getMyTimeOffRequests, createTimeOffRequest, getEmployee, setMyAvailability,
  getMyShiftRequests, requestShiftDrop, requestShiftSwap, cancelShiftRequest,
} from '@/lib/db';
import { OpenShiftsCard, CalendarFeedCard, GiveAwayModal, SwapModal } from '@/components/my-schedule/staff-cards';
import { todayISO, toISODate, parseISODate, weekRange, addDaysISO } from '@/lib/dates';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { Modal, inputCls, labelCls } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { cn, formatTime } from '@/lib/utils';
import { useOrgData } from '@/lib/org-data';
import { hoursByEmployee } from '@/lib/scheduling';
import { AvailabilityEditor } from '@/components/employees/availability-editor';
import type { WeeklyAvailability } from '@/types';

const DAY_KEYS: (keyof WeeklyAvailability)[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LEAVE_TYPES = ['Vacation', 'Sick Leave', 'Personal', 'Bereavement', 'Jury Duty', 'FMLA', 'Other'];
const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-300', approved: 'bg-green-500/15 text-green-300', denied: 'bg-red-500/15 text-red-300',
};

export default function MySchedulePage() {
  const { user, profile, logout, loading } = useAuth();
  const router = useRouter();
  const { taskTypes } = useOrgData();
  const [weekBase, setWeekBase] = useState(todayISO());
  const [shifts, setShifts] = useState<any[]>([]);
  const [weekShifts, setWeekShifts] = useState<any[]>([]);   // everyone's, for swaps
  const [mode, setMode] = useState<'week' | 'day'>('week');
  const [selectedDay, setSelectedDay] = useState(todayISO());
  const [swapping, setSwapping] = useState<any | null>(null);
  const [fetching, setFetching] = useState(true);
  const [requests, setRequests] = useState<any[]>([]);
  const [showTimeOff, setShowTimeOff] = useState(false);
  const [showAvailability, setShowAvailability] = useState(false);
  const [dropRequests, setDropRequests] = useState<any[]>([]);
  const [givingAway, setGivingAway] = useState<any | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const week = weekRange(weekBase);
  const weekLabel = `${format(parseISODate(week.start), 'MMM d')} – ${format(parseISODate(week.end), 'MMM d, yyyy')}`;
  const employeeId = profile?.employeeId;

  // Notification links open a specific week: /my-schedule?week=yyyy-MM-dd
  useEffect(() => {
    const w = new URLSearchParams(window.location.search).get('week');
    if (w && /^\d{4}-\d{2}-\d{2}$/.test(w)) { setWeekBase(w); setSelectedDay(w); }
  }, []);

  // Keep the selected day inside the week shown.
  useEffect(() => {
    if (selectedDay < week.start || selectedDay > week.end) {
      const t = todayISO();
      setSelectedDay(t >= week.start && t <= week.end ? t : week.start);
    }
  }, [week.start, week.end]);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user]);

  useEffect(() => {
    if (!profile?.orgId || !employeeId) { setFetching(false); return; }
    setFetching(true);
    // Staff only receive shifts from published weeks (enforced by the database).
    getShifts(profile.orgId, week.start, week.end)
      .then(rows => { setWeekShifts(rows); setShifts(rows.filter((s: any) => s.assignedEmployeeIds?.includes(employeeId))); })
      .catch(() => { setWeekShifts([]); setShifts([]); })
      .finally(() => setFetching(false));
  }, [profile?.orgId, employeeId, week.start, reloadTick]);

  function loadRequests() {
    if (!employeeId) return;
    getMyTimeOffRequests(employeeId).then(setRequests).catch(() => {});
    getMyShiftRequests(employeeId).then(setDropRequests).catch(() => {});
  }
  useEffect(loadRequests, [employeeId]);

  async function handleLogout() {
    await logout();
    router.replace('/login');
  }

  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(week.start, i));
  // Paid hours: unpaid meal breaks don't count.
  const totalHours = employeeId ? hoursByEmployee(shifts, taskTypes, week.start, week.end).get(employeeId) ?? 0 : 0;
  const today = todayISO();
  const upcomingRequests = requests.filter(r => r.endDate >= today);
  const myName = `${profile?.firstName ?? ''} ${profile?.lastName ?? ''}`.trim() || profile?.email || '';
  const visibleDays = mode === 'day' ? [selectedDay] : days;

  // Day mode steps a day at a time (moving the week along when needed).
  function step(dir: 1 | -1) {
    if (mode === 'week') {
      setWeekBase(toISODate((dir > 0 ? addWeeks : subWeeks)(parseISODate(weekBase), 1)));
      return;
    }
    const next = addDaysISO(selectedDay, dir);
    setSelectedDay(next);
    if (next < week.start || next > week.end) setWeekBase(next);
  }

  return (
    <div className="min-h-screen bg-sidebar text-white flex flex-col">
      <header className="border-b border-gray-800 px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 shrink-0 rounded-lg bg-indigo-600 flex items-center justify-center">
            <Zap size={16} className="text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">TimeSync</p>
            <p className="text-xs text-gray-500 truncate">{`${profile?.firstName ?? ''} ${profile?.lastName ?? ''}`.trim() || 'My Schedule'}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          {(profile?.role === 'admin' || profile?.role === 'supervisor') && (
            <button onClick={() => router.push(profile.role === 'admin' ? '/schedule' : '/students')}
              className="hidden sm:block rounded-lg px-3 py-1.5 text-xs text-gray-400 hover:text-white hover:bg-gray-800">
              {profile.role === 'admin' ? 'Admin view' : 'Student workers'}
            </button>
          )}
          <NotificationBell tone="dark" />
          <button onClick={handleLogout} aria-label="Sign out"
            className="flex items-center gap-2 rounded-lg px-2 sm:px-3 py-1.5 text-xs text-gray-400 hover:text-red-400 hover:bg-gray-800 transition-colors">
            <LogOut size={14} /> <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {!loading && profile && !employeeId ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-sm text-center">
            <AlertCircle size={28} className="mx-auto text-amber-400 mb-3" />
            <p className="text-sm font-semibold">Your login isn&apos;t linked to an employee record yet</p>
            <p className="text-xs text-gray-400 mt-1.5">
              Ask an administrator to link you under Settings → Users &amp; Access. Your shifts will appear here once they do.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-800">
            <button onClick={() => step(-1)} aria-label={mode === 'day' ? 'Previous day' : 'Previous week'}
              className="p-2 rounded-lg hover:bg-gray-800 text-gray-400 hover:text-white transition-colors">
              <ChevronLeft size={18} />
            </button>
            <div className="text-center">
              <p className="text-sm font-semibold text-white">
                {mode === 'day' ? format(parseISODate(selectedDay), 'EEEE, MMM d') : weekLabel}
                {mode === 'day' && selectedDay === today && <span className="ml-2 rounded-full bg-indigo-500/25 px-2 py-0.5 text-[11px] font-semibold text-indigo-200">Today</span>}
              </p>
              <p className="text-xs text-gray-400">
                {shifts.length} shift{shifts.length !== 1 ? 's' : ''} this week · {Number.isInteger(totalHours) ? totalHours : totalHours.toFixed(1)}h
              </p>
              <div role="tablist" aria-label="View" className="mt-2 inline-flex rounded-lg bg-gray-800 p-0.5">
                {(['day', 'week'] as const).map(m => (
                  <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                    className={cn('rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors',
                      mode === m ? 'bg-indigo-600 text-white' : 'text-gray-300 hover:text-white')}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <button onClick={() => step(1)} aria-label={mode === 'day' ? 'Next day' : 'Next week'}
              className="p-2 rounded-lg hover:bg-gray-800 text-gray-400 hover:text-white transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="flex-1 p-4 sm:p-6 space-y-6">
            {fetching ? (
              <div className="flex items-center justify-center h-48">
                <div className="h-6 w-6 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
              </div>
            ) : (
              <div className={cn('grid gap-2 sm:gap-3', mode === 'week' ? 'grid-cols-1 sm:grid-cols-7' : 'grid-cols-1 max-w-xl mx-auto w-full')}>
                {visibleDays.map(date => {
                  const dayShifts = shifts.filter(s => s.date === date).sort((a, b) => a.startTime.localeCompare(b.startTime));
                  const isToday = date === today;
                  const isSelected = date === selectedDay;
                  const myLeave = requests.filter(r => r.status === 'approved' && r.startDate <= date && date <= r.endDate);
                  return (
                    <div key={date} className={cn('sm:min-h-32 rounded-lg', 'flex sm:block gap-3 sm:gap-0 p-2',
                      mode === 'week' && dayShifts.length === 0 && !myLeave.length && !isToday && 'hidden sm:block',
                      isToday && 'bg-indigo-500/10 ring-1 ring-indigo-500/40',
                      mode === 'week' && isSelected && !isToday && 'ring-1 ring-gray-600')}>
                      <button onClick={() => { setSelectedDay(date); setMode('day'); }}
                        aria-label={`Show ${format(parseISODate(date), 'EEEE MMM d')}${isToday ? ' (today)' : ''}`}
                        aria-current={isToday ? 'date' : undefined}
                        className="w-12 sm:w-full shrink-0 text-center sm:mb-2 sm:pb-2 sm:border-b border-gray-800 rounded-md hover:bg-gray-800/60">
                        <p className={cn('text-xs', isToday ? 'text-indigo-300 font-semibold' : 'text-gray-400')}>{isToday ? 'Today' : DAY_NAMES[parseISODate(date).getDay()].slice(0, 3)}</p>
                        <p className={cn('text-lg font-bold mt-0.5', isToday ? 'text-indigo-300' : 'text-white')}>{format(parseISODate(date), 'd')}</p>
                      </button>
                      <div className="flex-1 space-y-2">
                        {myLeave.map(r => (
                          <p key={r.id} className={cn('rounded-md px-2 py-1 text-xs', /sick/i.test(r.leaveType) ? 'bg-red-500/15 text-red-200' : 'bg-gray-700/60 text-gray-200')}>
                            {r.leaveType}{r.startTime && r.endTime ? ` · ${formatTime(r.startTime)}–${formatTime(r.endTime)}` : ' · all day'}
                          </p>
                        ))}
                        {dayShifts.length === 0 ? (
                          <p className="text-xs text-gray-500 text-center pt-2">{mode === 'day' ? 'No shifts this day.' : '–'}</p>
                        ) : dayShifts.map(s => {
                          const coworkers = (s.assignedEmployeeNames ?? []).filter((_: string, idx: number) => s.assignedEmployeeIds[idx] !== employeeId);
                          const pendingDrop = dropRequests.find(r => r.shiftId === s.id && r.status === 'pending');
                          const isSwap = pendingDrop?.kind === 'swap';
                          return (
                            <div key={s.id} className="rounded-lg p-2.5 text-xs" style={{ backgroundColor: (s.color ?? '#6366f1') + '25', borderLeft: `3px solid ${s.color ?? '#6366f1'}` }}>
                              <p className="font-semibold text-white truncate">{s.title ?? 'Shift'}</p>
                              <div className="flex items-center gap-1 mt-1 text-gray-300">
                                <Clock size={10} /><span>{s.startTime?.slice(0, 5)} – {s.endTime?.slice(0, 5)}</span>
                              </div>
                              {s.locationName && (
                                <div className="flex items-center gap-1 mt-0.5 text-gray-400"><MapPin size={10} /><span className="truncate">{s.locationName}</span></div>
                              )}
                              {coworkers.length > 0 && (
                                <div className="flex items-start gap-1 mt-0.5 text-gray-400"><Users size={10} className="mt-0.5 shrink-0" /><span>With {coworkers.join(', ')}</span></div>
                              )}
                              {s.date >= today && (pendingDrop ? (
                                <div className="mt-1.5 flex items-center gap-2">
                                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">{isSwap ? 'Swap requested' : 'Give-away requested'}</span>
                                  <button onClick={async () => { await cancelShiftRequest(pendingDrop.id).catch(() => {}); loadRequests(); }}
                                    className="text-gray-400 hover:text-white underline-offset-2 hover:underline">Cancel</button>
                                </div>
                              ) : (
                                <div className="mt-1.5 flex gap-3">
                                  <button onClick={() => setGivingAway(s)} className="text-gray-300 hover:text-white underline-offset-2 hover:underline">
                                    Give away…
                                  </button>
                                  <button onClick={() => setSwapping(s)} className="text-gray-300 hover:text-white underline-offset-2 hover:underline">
                                    Swap…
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

            {!fetching && shifts.length === 0 && (
              <div className="text-center py-6">
                <p className="text-gray-400 text-sm">No shifts for you this week.</p>
                <p className="text-gray-600 text-xs mt-1">Shifts appear here once your manager publishes the week.</p>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4 max-w-3xl">
              <div className="rounded-xl border border-gray-800 p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-semibold flex items-center gap-2"><Plane size={14} className="text-indigo-400" /> Time off</p>
                  <button onClick={() => setShowTimeOff(true)} className="text-xs font-semibold text-indigo-400 hover:text-indigo-300">Request</button>
                </div>
                {upcomingRequests.length === 0 ? (
                  <p className="text-xs text-gray-500">No upcoming requests.</p>
                ) : (
                  <ul className="space-y-2">
                    {upcomingRequests.slice(0, 5).map(r => (
                      <li key={r.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-gray-300">{r.leaveType} · {format(parseISODate(r.startDate), 'MMM d')}{r.endDate !== r.startDate ? `–${format(parseISODate(r.endDate), 'MMM d')}` : ''}{r.startTime && r.endTime ? ` · ${formatTime(r.startTime)}–${formatTime(r.endTime)}` : ''}</span>
                        <span className={cn('rounded-full px-2 py-0.5 capitalize', STATUS_STYLE[r.status])}>{r.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-gray-800 p-4">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-sm font-semibold flex items-center gap-2"><CalendarCog size={14} className="text-indigo-400" /> Availability</p>
                  <button onClick={() => setShowAvailability(true)} className="text-xs font-semibold text-indigo-400 hover:text-indigo-300">Edit</button>
                </div>
                <p className="text-xs text-gray-500">Tell your manager which days and hours you can work. Scheduling uses it automatically.</p>
              </div>
              {employeeId && <OpenShiftsCard onClaimed={() => setReloadTick(t => t + 1)} />}
              {employeeId && <CalendarFeedCard employeeId={employeeId} />}
            </div>
          </div>
        </>
      )}

      {showTimeOff && profile && employeeId && (
        <TimeOffModal
          onClose={() => setShowTimeOff(false)}
          onSubmit={async data => {
            await createTimeOffRequest({
              orgId: profile.orgId, employeeId,
              employeeName: `${profile.firstName} ${profile.lastName}`.trim() || profile.email,
              ...data,
            });
            setShowTimeOff(false);
            loadRequests();
          }}
        />
      )}
      {givingAway && profile && employeeId && (
        <GiveAwayModal shift={givingAway} onClose={() => setGivingAway(null)}
          onSubmit={async note => {
            await requestShiftDrop({
              orgId: profile.orgId, shiftId: givingAway.id, employeeId,
              employeeName: `${profile.firstName} ${profile.lastName}`.trim() || profile.email, note,
            });
            setGivingAway(null);
            loadRequests();
          }} />
      )}
      {swapping && profile && employeeId && (
        <SwapModal shift={swapping} myId={employeeId}
          options={weekShifts.filter(s => s.date >= today)}
          onClose={() => setSwapping(null)}
          onSubmit={async d => {
            await requestShiftSwap({ orgId: profile.orgId, shiftId: swapping.id, employeeId, employeeName: myName, ...d });
            setSwapping(null);
            loadRequests();
          }} />
      )}
      {showAvailability && employeeId && (
        <AvailabilityModal employeeId={employeeId} onClose={() => setShowAvailability(false)} />
      )}
    </div>
  );
}

function TimeOffModal({ onClose, onSubmit }: {
  onClose: () => void;
  onSubmit: (d: { leaveType: string; startDate: string; endDate: string; reason?: string; startTime?: string; endTime?: string }) => Promise<void>;
}) {
  const [form, setForm] = useState({ leaveType: 'Vacation', startDate: '', endDate: '', reason: '', partDay: false, startTime: '13:00', endTime: '17:00' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!form.startDate || !form.endDate) { setError('Choose a start and end date.'); return; }
    if (form.endDate < form.startDate) { setError('The end date is before the start date.'); return; }
    if (form.partDay && form.endTime <= form.startTime) { setError('The end time must be after the start time.'); return; }
    setSaving(true); setError('');
    try {
      await onSubmit({
        leaveType: form.leaveType, startDate: form.startDate, endDate: form.endDate, reason: form.reason || undefined,
        startTime: form.partDay ? form.startTime : undefined, endTime: form.partDay ? form.endTime : undefined,
      });
    } catch (e: any) {
      setError(e?.message ?? 'Could not send the request.');
      setSaving(false);
    }
  }

  return (
    <Modal title="Request time off" subtitle="Your manager will be notified" onClose={onClose}
      footer={<>
        <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="sm" onClick={submit} loading={saving}>Send request</Button>
      </>}>
      <div className="space-y-4 text-gray-900">
        {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
        <div>
          <label className={labelCls}>Type</label>
          <select value={form.leaveType} onChange={e => setForm(f => ({ ...f, leaveType: e.target.value }))} className={inputCls}>
            {LEAVE_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>From</label>
            <input type="date" value={form.startDate} min={todayISO()}
              onChange={e => setForm(f => ({ ...f, startDate: e.target.value, endDate: f.endDate || e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>To</label>
            <input type="date" value={form.endDate} min={form.startDate || todayISO()}
              onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} className={inputCls} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={form.partDay} onChange={e => setForm(f => ({ ...f, partDay: e.target.checked }))} className="rounded border-gray-300" />
          Only part of the day
        </label>
        {form.partDay && (
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Out from</label>
              <input type="time" value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))} className={inputCls} /></div>
            <div><label className={labelCls}>Until</label>
              <input type="time" value={form.endTime} onChange={e => setForm(f => ({ ...f, endTime: e.target.value }))} className={inputCls} /></div>
          </div>
        )}
        <div>
          <label className={labelCls}>Note (optional)</label>
          <textarea value={form.reason} rows={2} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} className={inputCls + ' resize-none'} />
        </div>
      </div>
    </Modal>
  );
}

function AvailabilityModal({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const [avail, setAvail] = useState<WeeklyAvailability | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getEmployee(employeeId).then(emp => {
      const saved = emp?.weeklyAvailability ?? {};
      const blank = { start: '', end: '' };
      const base = Object.keys(saved).length
        ? saved
        : { mon: { start: '09:00', end: '17:00' }, tue: { start: '09:00', end: '17:00' }, wed: { start: '09:00', end: '17:00' }, thu: { start: '09:00', end: '17:00' }, fri: { start: '09:00', end: '17:00' } };
      setAvail(Object.fromEntries(DAY_KEYS.map(k => [k, base[k] ?? blank])) as WeeklyAvailability);
    }).catch(e => setError(e?.message ?? 'Could not load your availability.'));
  }, [employeeId]);

  async function save() {
    if (!avail) return;
    setSaving(true); setError('');
    try {
      await setMyAvailability(avail);
      onClose();
    } catch (e: any) {
      setError(e?.message ?? 'Could not save.');
      setSaving(false);
    }
  }

  return (
    <Modal title="My availability" subtitle="When you're able to work each week" onClose={onClose}
      footer={<>
        <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="sm" onClick={save} loading={saving} disabled={!avail}>Save</Button>
      </>}>
      {error && <p className="mb-3 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
      {!avail ? (
        <div className="flex justify-center py-6"><div className="h-5 w-5 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" /></div>
      ) : (
        <>
          <p className="mb-3 text-xs text-gray-500">Add another time if you can work two separate stretches in one day (e.g. mornings and evenings).</p>
          <AvailabilityEditor value={avail} onChange={setAvail} />
        </>
      )}
    </Modal>
  );
}
