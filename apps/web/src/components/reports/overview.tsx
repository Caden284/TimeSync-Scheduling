'use client';

import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell,
} from 'recharts';
import { Users, AlertTriangle, Activity, Clock, Calendar, CheckCircle2 } from 'lucide-react';
import { format, subWeeks, startOfWeek, endOfWeek } from 'date-fns';
import { workHours } from '@/lib/rule-engine';
import { hoursByEmployee, toEngineShift } from '@/lib/scheduling';
import type { TaskType } from '@/types';

const DEPT_COLORS = ['#6366f1', '#f97316', '#8b5cf6', '#06b6d4', '#22c55e', '#ec4899', '#14b8a6'];

export function fmtCurrency(n: number) {
  return n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${n.toFixed(0)}`;
}

const rate = (e: any) => parseFloat(e?.payRate ?? '0') || 0;

function StatCard({ label, value, sub, icon, color }: { label: string; value: string; sub?: string; icon: React.ReactNode; color: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-gray-600">{label}</p>
        <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${color}`}>{icon}</div>
      </div>
      <p className="text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

// Charts over the last five weeks. Hours are paid hours counted the way
// Auto-Schedule counts them (overlapping multitask time once, unpaid lunches
// out), and cost uses each person's own pay rate.
export function ReportsOverview({ employees, shifts, timeOff, taskTypes }: {
  employees: any[]; shifts: any[]; timeOff: any[]; taskTypes: TaskType[];
}) {
  const byId = new Map(employees.map(e => [e.id, e]));
  const totalShifts   = shifts.length;
  const openShifts    = shifts.filter(s => s.isOpen).length;
  const filledShifts  = totalShifts - openShifts;
  const coverageRate  = totalShifts > 0 ? ((filledShifts / totalShifts) * 100).toFixed(1) : '—';
  const hasRates = employees.some(e => rate(e) > 0);

  const weekRange = (weeksAgo: number) => {
    const ws = startOfWeek(subWeeks(new Date(), weeksAgo), { weekStartsOn: 0 });
    return { ws, start: format(ws, 'yyyy-MM-dd'), end: format(endOfWeek(ws, { weekStartsOn: 0 }), 'yyyy-MM-dd') };
  };
  const costOf = (hours: Map<string, number>) => [...hours].reduce((sum, [id, h]) => sum + h * rate(byId.get(id)), 0);
  const total = (hours: Map<string, number>) => [...hours.values()].reduce((a, b) => a + b, 0);

  // ── Weekly trend (last 5 weeks) ──────────────────────────────────────────────
  const weeklyTrend = Array.from({ length: 5 }, (_, i) => {
    const w = weekRange(4 - i);
    const weekShifts = shifts.filter(s => s.date >= w.start && s.date <= w.end);
    const hours = hoursByEmployee(shifts, taskTypes, w.start, w.end);
    return {
      week: format(w.ws, 'MMM d'),
      shifts: weekShifts.length,
      hours: Math.round(total(hours)),
      cost: Math.round(costOf(hours)),
      open: weekShifts.filter(s => s.isOpen).length,
    };
  });
  const allHours = hoursByEmployee(shifts, taskTypes, weekRange(4).start, weekRange(0).end);
  const totalScheduledHours = total(allHours);
  const estimatedLaborCost = costOf(allHours);

  const thisWeek = weekRange(0);
  const weekHoursByPerson = hoursByEmployee(shifts, taskTypes, thisWeek.start, thisWeek.end);
  const avgHoursPerEmployee = weekHoursByPerson.size > 0 ? (total(weekHoursByPerson) / weekHoursByPerson.size).toFixed(1) : '0';
  const pendingTimeOff = timeOff.filter(r => r.status === 'pending').length;

  // ── Department breakdown ─────────────────────────────────────────────────────
  const deptMap: Record<string, { name: string; shifts: number; hours: number; cost: number }> = {};
  for (const s of shifts.filter(s => (s.assignedEmployeeIds ?? []).length)) {
    const key = s.departmentName ?? 'Unassigned';
    if (!deptMap[key]) deptMap[key] = { name: key, shifts: 0, hours: 0, cost: 0 };
    const each = workHours({ taskTypes }, toEngineShift(s));
    deptMap[key].shifts += 1;
    for (const id of s.assignedEmployeeIds) {
      deptMap[key].hours += each;
      deptMap[key].cost  += each * rate(byId.get(id));
    }
  }
  const deptBreakdown = Object.values(deptMap).sort((a, b) => b.hours - a.hours);

  // ── Employment type breakdown ────────────────────────────────────────────────
  const typeMap: Record<string, number> = {};
  for (const e of employees) {
    const t = (e.employmentType ?? 'unknown').replace('_', '-');
    typeMap[t] = (typeMap[t] ?? 0) + 1;
  }
  const typeBreakdown = Object.entries(typeMap).map(([name, value]) => ({ name, value }));

  const torByStatus = {
    pending:  timeOff.filter(r => r.status === 'pending').length,
    approved: timeOff.filter(r => r.status === 'approved').length,
    denied:   timeOff.filter(r => r.status === 'denied').length,
  };

  return (
    <div className="space-y-6">

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Employees" value={String(employees.length)} sub={`${employees.filter(e => e.employmentType === 'full_time').length} full-time`} icon={<Users size={15} className="text-indigo-600" />} color="bg-indigo-50" />
        <StatCard label="Scheduled Hours" value={`${Math.round(totalScheduledHours)}h`} sub={`paid, last 5 weeks · ${avgHoursPerEmployee}h avg per person this week`} icon={<Clock size={15} className="text-blue-600" />} color="bg-blue-50" />
        <StatCard label="Est. Labor Cost" value={hasRates ? fmtCurrency(estimatedLaborCost) : '—'} sub={hasRates ? 'each person at their own rate' : 'add pay rates'} icon={<Activity size={15} className="text-green-600" />} color="bg-green-50" />
        <StatCard label="Coverage Rate" value={totalShifts > 0 ? `${coverageRate}%` : '—'} sub={`${filledShifts}/${totalShifts} shifts filled`} icon={<CheckCircle2 size={15} className="text-emerald-600" />} color="bg-emerald-50" />
        <StatCard label="Open Shifts" value={String(openShifts)} sub={openShifts > 0 ? 'need coverage' : 'fully covered'} icon={<AlertTriangle size={15} className={openShifts > 0 ? 'text-amber-600' : 'text-gray-500'} />} color={openShifts > 0 ? 'bg-amber-50' : 'bg-gray-50'} />
        <StatCard label="Time-Off Pending" value={String(pendingTimeOff)} sub={`${torByStatus.approved} approved`} icon={<Calendar size={15} className="text-purple-600" />} color="bg-purple-50" />
      </div>

      {/* Weekly trend */}
      {weeklyTrend.some(w => w.shifts > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="text-sm font-semibold text-gray-900 mb-4">Shifts & Hours — Last 5 Weeks</h3>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={weeklyTrend} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#9ca3af' }} />
                <YAxis yAxisId="shifts" orientation="left" allowDecimals={false} tick={{ fontSize: 11, fill: '#9ca3af' }} />
                <YAxis yAxisId="hours"  orientation="right" tick={{ fontSize: 11, fill: '#9ca3af' }} />
                <Tooltip contentStyle={{ border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line yAxisId="shifts" type="monotone" dataKey="shifts" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} name="Total Shifts" />
                <Line yAxisId="hours"  type="monotone" dataKey="hours"  stroke="#06b6d4" strokeWidth={2} dot={{ r: 3 }} strokeDasharray="4 2" name="Hours Scheduled" />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Employment type donut */}
          {typeBreakdown.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-4">Staff by Type</h3>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={typeBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3}>
                    {typeBreakdown.map((_, i) => <Cell key={i} fill={DEPT_COLORS[i % DEPT_COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2">
                {typeBreakdown.map((t, i) => (
                  <div key={t.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <div className="h-2 w-2 rounded-full" style={{ backgroundColor: DEPT_COLORS[i % DEPT_COLORS.length] }} />
                      <span className="text-gray-600 capitalize">{t.name}</span>
                    </div>
                    <span className="font-medium text-gray-900">{t.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Department hours bar chart */}
      {deptBreakdown.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">Hours by Department</h3>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={deptBreakdown} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#9ca3af' }} />
              <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} unit="h" />
              <Tooltip formatter={v => [`${Number(v).toFixed(1)}h`, 'Hours']} contentStyle={{ border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="hours" radius={[4, 4, 0, 0]} name="Hours">
                {deptBreakdown.map((_, i) => <Cell key={i} fill={DEPT_COLORS[i % DEPT_COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Department detail table */}
      {deptBreakdown.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">Department Summary</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  {['Department', 'Filled Shifts', 'Scheduled Hours', 'Est. Cost'].map(h => (
                    <th key={h} className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {deptBreakdown.map((row, i) => (
                  <tr key={row.name} className="hover:bg-gray-50/50 transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-2 rounded-full" style={{ backgroundColor: DEPT_COLORS[i % DEPT_COLORS.length] }} />
                        <span className="font-medium text-gray-900">{row.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-gray-700">{row.shifts}</td>
                    <td className="py-2.5 px-3 text-gray-700">{row.hours.toFixed(1)}h</td>
                    <td className="py-2.5 px-3 text-gray-700">{hasRates ? fmtCurrency(row.cost) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-gray-200">
                <tr>
                  <td className="py-2.5 px-3 font-bold text-gray-900">Total</td>
                  <td className="py-2.5 px-3 font-medium">{deptBreakdown.reduce((s, r) => s + r.shifts, 0)}</td>
                  <td className="py-2.5 px-3 font-medium">{deptBreakdown.reduce((s, r) => s + r.hours, 0).toFixed(1)}h</td>
                  <td className="py-2.5 px-3 font-bold">{hasRates ? fmtCurrency(deptBreakdown.reduce((s, r) => s + r.cost, 0)) : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Time-off summary */}
      {timeOff.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">Time-Off Summary</h3>
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Pending',  value: torByStatus.pending,  color: 'text-amber-600', bg: 'bg-amber-50'  },
              { label: 'Approved', value: torByStatus.approved, color: 'text-green-600', bg: 'bg-green-50'  },
              { label: 'Denied',   value: torByStatus.denied,   color: 'text-red-600',   bg: 'bg-red-50'    },
            ].map(s => (
              <div key={s.label} className={`rounded-xl p-4 ${s.bg}`}>
                <p className="text-xs text-gray-600 mb-1">{s.label}</p>
                <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
