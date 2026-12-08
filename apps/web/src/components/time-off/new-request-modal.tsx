'use client';

import { useState } from 'react';
import { Modal, inputCls, labelCls } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Send } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { createTimeOffRequest } from '@/lib/db';
import { todayISO } from '@/lib/dates';

// mode 'callout': an admin or supervisor logging that someone called out
// sick. It is saved as already-approved Sick Leave so it shows on the
// schedule straight away and the affected shifts are flagged for cover.
interface Props { onClose: () => void; onSaved: (req: any) => void; employees?: any[]; mode?: 'request' | 'callout'; }

const LEAVE_TYPES = ['Vacation', 'Sick Leave', 'Personal', 'Bereavement', 'Jury Duty', 'FMLA', 'Other'];

export function NewRequestModal({ onClose, onSaved, employees = [], mode = 'request' }: Props) {
  const callout = mode === 'callout';
  const { profile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    employeeId: profile?.employeeId ?? '',
    employeeName: profile ? `${profile.firstName} ${profile.lastName}` : '',
    leaveType: callout ? 'Sick Leave' : 'Vacation',
    startDate: callout ? todayISO() : '', endDate: callout ? todayISO() : '', reason: '',
    partDay: false, startTime: '13:00', endTime: '17:00',
  });
  function set(k: string, v: string | boolean) { setForm(p => ({ ...p, [k]: v })); }

  async function handleSave() {
    if (!form.startDate || !form.endDate) { setError('Start and end dates are required.'); return; }
    if (employees.length > 0 && !form.employeeId) { setError('Choose who the time off is for.'); return; }
    if (!form.employeeName) { setError('Employee name is required.'); return; }
    if (form.endDate < form.startDate) { setError('The end date is before the start date.'); return; }
    if (form.partDay && form.endTime <= form.startTime) { setError('The end time must be after the start time.'); return; }
    setSaving(true); setError('');
    try {
      const doc = await createTimeOffRequest({
        orgId: profile?.orgId ?? '',
        employeeId: form.employeeId,
        employeeName: form.employeeName,
        leaveType: form.leaveType,
        startDate: form.startDate,
        endDate: form.endDate,
        reason: form.reason,
        startTime: form.partDay ? form.startTime : undefined,
        endTime: form.partDay ? form.endTime : undefined,
        status: callout ? 'approved' : 'pending',
      });
      onSaved({
        id: doc.id, employeeId: form.employeeId, employeeName: form.employeeName, leaveType: form.leaveType,
        startDate: form.startDate, endDate: form.endDate, reason: form.reason,
        startTime: form.partDay ? form.startTime : undefined, endTime: form.partDay ? form.endTime : undefined,
        status: callout ? 'approved' : 'pending', submittedAt: todayISO(),
      });
      onClose();
    } catch (e: any) {
      setError(e?.message ?? 'Failed to submit request.');
    } finally { setSaving(false); }
  }

  return (
    <Modal title={callout ? 'Log a call-out' : 'New Time Off Request'} onClose={onClose}
      footer={<>
        <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="sm" leftIcon={<Send size={13} />} onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : callout ? 'Log call-out' : 'Submit Request'}
        </Button>
      </>}>
      <div className="space-y-4">
        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
        {callout && (
          <p className="text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2">
            Saved as approved. It shows on the schedule right away and any shift they&apos;re on is flagged as needing cover.
          </p>
        )}

        {employees.length > 0 ? (
          <div><label className={labelCls}>Employee</label>
            <select value={form.employeeId} onChange={e => {
              const emp = employees.find(x => x.id === e.target.value);
              set('employeeId', e.target.value);
              if (emp) set('employeeName', `${emp.firstName} ${emp.lastName}`);
            }} className={inputCls}>
              <option value="">Select employee…</option>
              {employees.map(emp => (
                <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>
              ))}
            </select>
          </div>
        ) : (
          <div><label className={labelCls}>Employee Name</label>
            <input value={form.employeeName} onChange={e => set('employeeName', e.target.value)} className={inputCls} /></div>
        )}

        <div><label className={labelCls}>Leave Type</label>
          <select value={form.leaveType} onChange={e => set('leaveType', e.target.value)} className={inputCls}>
            {LEAVE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Start Date *</label>
            <input type="date" value={form.startDate} onChange={e => set('startDate', e.target.value)} className={inputCls} /></div>
          <div><label className={labelCls}>End Date *</label>
            <input type="date" value={form.endDate} min={form.startDate} onChange={e => set('endDate', e.target.value)} className={inputCls} /></div>
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={form.partDay} onChange={e => set('partDay', e.target.checked)} className="rounded border-gray-300" />
          Only part of the day (e.g. leaving sick at 1 PM)
        </label>
        {form.partDay && (
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Out from</label>
              <input type="time" value={form.startTime} onChange={e => set('startTime', e.target.value)} className={inputCls} /></div>
            <div><label className={labelCls}>Until</label>
              <input type="time" value={form.endTime} onChange={e => set('endTime', e.target.value)} className={inputCls} /></div>
          </div>
        )}

        <div><label className={labelCls}>Reason (optional)</label>
          <textarea value={form.reason} onChange={e => set('reason', e.target.value)}
            rows={3} placeholder="Brief description…" className={inputCls + ' resize-none'} /></div>
      </div>
    </Modal>
  );
}
