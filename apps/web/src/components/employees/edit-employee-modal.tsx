'use client';

import { useState } from 'react';
import { Modal, inputCls, labelCls } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Save, Trash2 } from 'lucide-react';
import { updateEmployee, deactivateEmployee, updateEmployeeAvailability } from '@/lib/db';
import { useOrgData } from '@/lib/org-data';
import { cn } from '@/lib/utils';
import type { WeeklyAvailability } from '@/types';
import { RegularShiftEditor, type RegularHours } from './regular-shift-editor';
import { AvailabilityEditor } from './availability-editor';
import { SeasonHoursEditor } from './season-hours-editor';

interface Props { employee: any; onClose: () => void; onSaved: (emp: any) => void; onDeleted: (id: string) => void; }

const BLANK_AVAIL: WeeklyAvailability = {
  sun: { start: '', end: '' }, mon: { start: '08:00', end: '17:00' },
  tue: { start: '08:00', end: '17:00' }, wed: { start: '08:00', end: '17:00' },
  thu: { start: '08:00', end: '17:00' }, fri: { start: '08:00', end: '17:00' },
  sat: { start: '', end: '' },
};

function parseAvailability(raw?: Partial<WeeklyAvailability> | null): WeeklyAvailability {
  if (!raw || Object.keys(raw).length === 0) return BLANK_AVAIL;
  return { ...BLANK_AVAIL, ...raw };
}

export function EditEmployeeModal({ employee, onClose, onSaved, onDeleted }: Props) {
  const { departments, workerTypes } = useOrgData();
  const [tab, setTab] = useState<'info' | 'shift' | 'availability' | 'seasons'>('info');
  const [regular, setRegular] = useState<RegularHours>(employee.regularHours ?? {});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    firstName: employee.firstName ?? '',
    lastName:  employee.lastName  ?? '',
    email:     employee.email     ?? '',
    phone:     employee.phone     ?? '',
    role:      employee.role ?? employee.primaryRole?.name ?? '',
    departmentId: employee.departmentId ?? employee.primaryDept?.id ?? '',
    employmentType: employee.employmentType ?? 'full_time',
    payRate: employee.payRate ? String(employee.payRate) : '',
    workerTypeId: employee.workerTypeId ?? '',
  });
  const [avail, setAvail] = useState<WeeklyAvailability>(
    parseAvailability(employee.weeklyAvailability)
  );
  function set(k: string, v: string) { setForm(p => ({ ...p, [k]: v })); }

  async function handleSave() {
    setSaving(true); setError('');
    try {
      const empId = employee.id;
      const dept = departments.find(d => d.id === form.departmentId);
      const payRate = form.payRate ? parseFloat(form.payRate) : null;
      await updateEmployee(empId, {
        firstName: form.firstName, lastName: form.lastName, email: form.email,
        phone: form.phone, role: form.role,
        departmentId: dept?.id ?? null, departmentName: dept?.name ?? null,
        employmentType: form.employmentType,
        payRate,
        ...(workerTypes.length ? { workerTypeId: form.workerTypeId || null } : {}),
        // Only sent when changed, so saving works before the regular-shifts migration.
        ...(JSON.stringify(regular) !== JSON.stringify(employee.regularHours ?? {}) ? { regularHours: regular } : {}),
      });
      await updateEmployeeAvailability(empId, avail);
      onSaved({ ...employee, ...form, workerTypeId: form.workerTypeId || null, departmentName: dept?.name ?? null, payRate, weeklyAvailability: avail, regularHours: regular });
      onClose();
    } catch (e: any) { setError(e?.message ?? 'Save failed.'); }
    finally { setSaving(false); }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await deactivateEmployee(employee.id);
      onDeleted(employee.id);
      onClose();
    } catch (e: any) { setError(e?.message ?? 'Delete failed.'); setSaving(false); }
  }

  if (confirmDelete) return (
    <Modal title="Remove Employee" onClose={onClose}
      footer={<>
        <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>Cancel</Button>
        <Button variant="danger" size="sm" onClick={handleDelete} disabled={saving}>
          {saving ? 'Removing…' : 'Yes, Remove'}
        </Button>
      </>}>
      <p className="text-sm text-gray-700">Remove <strong>{form.firstName} {form.lastName}</strong> from the team? They&apos;ll be taken off any upcoming shifts and won&apos;t appear in scheduling. Past shifts and reports keep their history.</p>
    </Modal>
  );

  return (
    <Modal title="Edit Employee" subtitle={`${employee.firstName} ${employee.lastName}`} onClose={onClose}
      footer={<>
        <button onClick={() => setConfirmDelete(true)} className="mr-auto flex items-center gap-1.5 text-xs text-red-600 hover:text-red-800 transition-colors">
          <Trash2 size={12} /> Remove
        </button>
        <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="sm" leftIcon={<Save size={13} />} onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save Changes'}
        </Button>
      </>}>

      {/* Tab bar */}
      <div className="flex gap-1 mb-4 border-b border-gray-100 -mt-1">
        {(['info', 'shift', 'availability', 'seasons'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors capitalize',
              tab === t ? 'border-indigo-500 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            )}
          >
            {t === 'info' ? 'Profile' : t === 'shift' ? 'Regular shift' : t === 'availability' ? 'Availability' : 'By season'}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 mb-3">{error}</p>}

      {tab === 'shift' && <RegularShiftEditor value={regular} onChange={setRegular} />}

      {tab === 'seasons' && employee.orgId && (
        <SeasonHoursEditor employee={{ id: employee.id, orgId: employee.orgId }} usualAvailability={avail} usualRegular={regular} />
      )}

      {tab === 'info' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>First Name</label>
              <input value={form.firstName} onChange={e => set('firstName', e.target.value)} className={inputCls} /></div>
            <div><label className={labelCls}>Last Name</label>
              <input value={form.lastName} onChange={e => set('lastName', e.target.value)} className={inputCls} /></div>
          </div>
          <div><label className={labelCls}>Email</label>
            <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={inputCls} /></div>
          <div><label className={labelCls}>Phone</label>
            <input type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} className={inputCls} /></div>
          <div><label className={labelCls}>Job Title / Role</label>
            <input value={form.role} onChange={e => set('role', e.target.value)} className={inputCls} /></div>
<div><label className={labelCls}>Worker Type</label>
            <select value={form.workerTypeId} onChange={e => set('workerTypeId', e.target.value)} className={inputCls}>
              <option value="">Not set</option>
              {workerTypes.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <p className="text-[10px] text-gray-500 mt-1">Decides which tasks they can be scheduled for.</p>
          </div>
          <div><label className={labelCls}>Department</label>
            <select value={form.departmentId} onChange={e => set('departmentId', e.target.value)} className={inputCls}>
              <option value="">No department</option>
              {departments.map(d => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Employment Type</label>
              <select value={form.employmentType} onChange={e => set('employmentType', e.target.value)} className={inputCls}>
                <option value="full_time">Full-time</option>
                <option value="part_time">Part-time</option>
                <option value="contract">Contract</option>
                <option value="per_diem">Per Diem</option>
              </select>
            </div>
            <div><label className={labelCls}>Pay Rate ($/hr)</label>
              <input type="number" min="0" step="0.01" value={form.payRate} onChange={e => set('payRate', e.target.value)} className={inputCls} /></div>
          </div>
        </div>
      )}

      {tab === 'availability' && Object.keys(regular).length > 0 && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          This person has a regular shift, so Auto-Schedule uses that instead of availability. Set their lunch times on the Regular shift tab.
        </p>
      )}
      {tab === 'availability' && (
        <div>
          <p className="text-xs text-gray-500 mb-3">Recurring weekly availability. A day can have more than one window (e.g. mornings and evenings).</p>
          <AvailabilityEditor value={avail} onChange={setAvail} />
        </div>
      )}
    </Modal>
  );
}
