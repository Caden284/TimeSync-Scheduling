'use client';

import { useCallback, useState } from 'react';
import { AlertTriangle, Users } from 'lucide-react';
import type { Shift } from '@/types';
import { formatShiftTime } from '@/lib/utils';

interface HoverState { shift: Shift; x: number; y: number; notes?: string[] }

// Hover (or keyboard focus) on a shift shows everyone on it and how many more
// it needs. `bind(shift, notes?)` goes on the element; render `card` once.
export function useShiftHover() {
  const [hover, setHover] = useState<HoverState | null>(null);

  const bind = useCallback((shift: Shift, notes?: string[]) => ({
    onMouseEnter: (e: React.MouseEvent) => setHover({ shift, x: e.clientX, y: e.clientY, notes }),
    onMouseMove: (e: React.MouseEvent) => setHover(h => (h && h.shift.id === shift.id ? { ...h, x: e.clientX, y: e.clientY } : h)),
    onMouseLeave: () => setHover(null),
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      setHover({ shift, x: r.left + r.width / 2, y: r.bottom, notes });
    },
    onBlur: () => setHover(null),
  }), []);

  const card = hover ? <ShiftHoverCard {...hover} /> : null;
  return { bind, card };
}

function ShiftHoverCard({ shift, x, y, notes }: HoverState) {
  const names = shift.assignedEmployeeNames ?? shift.assignments.map(a => `${a.employee?.firstName ?? ''} ${a.employee?.lastName ?? ''}`.trim());
  const need = Math.max(0, (shift.minStaff ?? 1) - names.length);
  // Keep the card on screen.
  const left = Math.min(x + 14, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 260);
  const top = Math.min(y + 14, (typeof window !== 'undefined' ? window.innerHeight : 800) - 180);

  return (
    <div role="tooltip" className="pointer-events-none fixed z-[110] w-60 rounded-lg border border-amber-200 bg-amber-50 p-3 shadow-xl text-xs"
      style={{ left, top }}>
      <p className="font-semibold text-gray-900">{shift.title ?? 'Shift'}: {formatShiftTime(shift.startTime, shift.endTime)}</p>
      {shift.department?.name && <p className="text-[11px] text-gray-500">{shift.department.name}</p>}
      <div className="mt-2 space-y-0.5">
        {names.length ? names.map((n, i) => (
          <p key={i} className="flex items-center gap-1.5 text-gray-800"><Users size={10} className="text-gray-500" />{n}</p>
        )) : <p className="text-gray-500">No one assigned</p>}
      </div>
      <p className={need ? 'mt-2 font-medium text-amber-700' : 'mt-2 font-medium text-green-700'}>
        {need ? `Needs ${need} more (${names.length}/${shift.minStaff ?? 1})` : `Fully staffed (${names.length}/${shift.minStaff ?? 1})`}
      </p>
      {notes?.map((n, i) => (
        <p key={i} className="mt-1 flex items-start gap-1 text-red-700"><AlertTriangle size={10} className="mt-0.5 shrink-0" />{n}</p>
      ))}
    </div>
  );
}
