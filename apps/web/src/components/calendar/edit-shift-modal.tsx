'use client';

import { useState } from 'react';
import { Portal } from '@/components/ui/portal';
import { X, Save, Trash2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn, formatTime } from '@/lib/utils';
import type { Shift } from '@/types';
import { useOrgData } from '@/lib/org-data';
import { ColorField } from '@/components/ui/color-field';

interface EditShiftModalProps {
  shift: Shift;
  mode: 'edit' | 'delete';
  // 'series': this shift and the repeating series' later shifts.
  onSave: (updated: Partial<Shift>, scope: 'one' | 'series') => void;
  onDelete: (shiftId: string, scope: 'one' | 'series') => void;
  onClose: () => void;
}

export function EditShiftModal({ shift, mode, onSave, onDelete, onClose }: EditShiftModalProps) {
  const { departments, locations, taskTypes } = useOrgData();
  const [form, setForm] = useState({
    title:        shift.title ?? '',
    date:         shift.date,
    startTime:    shift.startTime.slice(0, 5),   // "07:00"
    endTime:      shift.endTime.slice(0, 5),
    departmentId: shift.departmentId ?? '',
    locationId:   shift.locationId ?? '',
    minStaff:     String(shift.minStaff),
    maxStaff:     shift.maxStaff ? String(shift.maxStaff) : '',
    shiftType:    shift.shiftType,
    notes:        shift.notes ?? '',
    color:        shift.color ?? '#6366f1',
    taskTypeId:   shift.taskTypeId ?? '',
  });

  function update(key: string, value: string) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  const [scope, setScope] = useState<'one' | 'series'>('one');
  const scopePicker = shift.seriesId ? (
    <fieldset className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
      <legend className="px-1 text-xs font-semibold text-indigo-800">This is a repeating shift</legend>
      {([['one', 'This shift only'], ['series', 'This and all later shifts in the series']] as const).map(([id, label]) => (
        <label key={id} className="mt-1 flex items-center gap-2 text-sm text-gray-700">
          <input type="radio" name="series-scope" checked={scope === id} onChange={() => setScope(id)} />
          {label}
        </label>
      ))}
      {scope === 'series' && mode === 'edit' && (
        <p className="mt-1 text-[11px] text-gray-500">Times, task, staffing, color and notes change on every later date; the date itself only changes for this one.</p>
      )}
    </fieldset>
  ) : null;

  function handleSave() {
    const dept = departments.find(d => d.id === form.departmentId);
    const loc  = locations.find(l => l.id === form.locationId);
    onSave({
      title:           form.title || undefined,
      date:            form.date,
      startTime:       form.startTime + ':00',
      endTime:         form.endTime + ':00',
      departmentId:    dept?.id,
      departmentName:  dept?.name,
      departmentColor: dept?.color,
      locationId:      loc?.id,
      locationName:    loc?.name,
      shiftType:       form.shiftType,
      minStaff:        Math.max(1, Number(form.minStaff) || 1),
      maxStaff:        form.maxStaff ? Number(form.maxStaff) : undefined,
      notes:           form.notes || undefined,
      color:           form.color,
      ...(taskTypes.length ? { taskTypeId: form.taskTypeId || undefined } : {}),
    } as Partial<Shift>, scope);
    onClose();
  }

  // ── Delete confirmation ──────────────────────────────────────
  if (mode === 'delete') {
    return (
      <Backdrop onClose={onClose}>
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="h-10 w-10 rounded-full bg-red-100 flex items-center justify-center">
              <AlertTriangle size={18} className="text-red-600" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">Delete Shift</h2>
              <p className="text-xs text-gray-500">This cannot be undone</p>
            </div>
          </div>
          <p className="text-sm text-gray-700 mb-2">
            Are you sure you want to delete <strong>{shift.title ?? 'this shift'}</strong>?
          </p>
          <p className="text-sm text-gray-500 mb-6">
            {shift.date} · {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
            {shift.assignments.length > 0 && (
              <span className="block mt-1 text-amber-600 font-medium">
                ⚠️ This shift has {shift.assignments.length} employee{shift.assignments.length > 1 ? 's' : ''} assigned — they'll be notified if this week is published.
              </span>
            )}
          </p>
          {scopePicker && <div className="mb-4">{scopePicker}</div>}
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={() => { onDelete(shift.id, scope); onClose(); }} leftIcon={<Trash2 size={13} />}>
              {scope === 'series' ? 'Delete these shifts' : 'Delete Shift'}
            </Button>
          </div>
        </div>
      </Backdrop>
    );
  }

  // ── Edit form ────────────────────────────────────────────────
  return (
    <Backdrop onClose={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Edit shift" className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-bold text-gray-900">Edit Shift</h2>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded-lg text-gray-500 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto max-h-[70vh]">

          {/* Title */}
          <FormField label="Shift Title">
            <input type="text" value={form.title} onChange={e => update('title', e.target.value)}
              placeholder="e.g. ICU Day Shift" className={inputCls} />
          </FormField>

          {taskTypes.length > 0 && (
            <FormField label="Task">
              <select value={form.taskTypeId} onChange={e => update('taskTypeId', e.target.value)} className={inputCls} aria-label="Task">
                <option value="">No task (anyone)</option>
                {taskTypes.map(t => <option key={t.id} value={t.id}>{t.name}{t.isBreak ? ' (break)' : ''}</option>)}
              </select>
            </FormField>
          )}

          {/* Date + Times */}
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Date">
              <input type="date" value={form.date} onChange={e => update('date', e.target.value)} className={inputCls} />
            </FormField>
            <FormField label="Start Time">
              <input type="time" value={form.startTime} onChange={e => update('startTime', e.target.value)} className={inputCls} />
            </FormField>
            <FormField label="End Time">
              <input type="time" value={form.endTime} onChange={e => update('endTime', e.target.value)} className={inputCls} />
            </FormField>
          </div>

          {/* Department + Location */}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Department">
              <select value={form.departmentId} onChange={e => update('departmentId', e.target.value)} className={inputCls}>
                <option value="">No department</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </FormField>
            <FormField label="Location">
              <select value={form.locationId} onChange={e => update('locationId', e.target.value)} className={inputCls}>
                <option value="">No location</option>
                {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </FormField>
          </div>

          {/* Staffing + Type */}
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Min Staff">
              <input type="number" min="1" max="500" value={form.minStaff}
                onChange={e => update('minStaff', e.target.value)} className={inputCls} />
            </FormField>
            <FormField label="Max Staff">
              <input type="number" min="1" max="500" value={form.maxStaff} placeholder="No limit"
                onChange={e => update('maxStaff', e.target.value)} className={inputCls} />
            </FormField>
            <FormField label="Type">
              <select value={form.shiftType} onChange={e => update('shiftType', e.target.value)} className={inputCls}>
                {['fixed', 'overnight', 'split', 'oncall'].map(t => <option key={t} value={t}>{t === 'oncall' ? 'On-call' : t[0].toUpperCase() + t.slice(1)}</option>)}
              </select>
            </FormField>
          </div>

          {/* Color */}
          <FormField label="Color">
            <ColorField value={form.color} onChange={c => update('color', c)} />
          </FormField>

          {scopePicker}

          {/* Notes */}
          <FormField label="Notes">
            <textarea value={form.notes} onChange={e => update('notes', e.target.value)}
              rows={3} placeholder="Any instructions for this shift…"
              className={cn(inputCls, 'resize-none')} />
          </FormField>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50/50 rounded-b-2xl">
          <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSave} leftIcon={<Save size={13} />}>
            Save Changes
          </Button>
        </div>
      </div>
    </Backdrop>
  );
}

function Backdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <Portal>
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      {children}
    </div>
    </Portal>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-700 mb-1.5">{label}</label>
      {children}
    </div>
  );
}

const inputCls = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors';
