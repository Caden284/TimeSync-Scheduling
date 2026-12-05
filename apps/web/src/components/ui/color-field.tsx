'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

export const SWATCHES = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#64748b'];

const HEX = /^#[0-9a-f]{6}$/i;

// Swatches, a full color picker, and a HEX code box. Shorthand (#abc) and a
// missing # are accepted and normalized to #aabbcc.
export function ColorField({ value, onChange, swatches = SWATCHES, label = 'Color', className }: {
  value: string; onChange: (hex: string) => void; swatches?: string[]; label?: string; className?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);

  function commit(raw: string) {
    let v = raw.trim();
    if (!v.startsWith('#')) v = `#${v}`;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
    if (HEX.test(v)) onChange(v.toLowerCase());
    else setText(value);
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {swatches.map(c => (
        <button key={c} type="button" onClick={() => onChange(c)} aria-label={`${label} ${c}`} aria-pressed={value.toLowerCase() === c}
          className={cn('h-6 w-6 rounded-full transition-all', value.toLowerCase() === c ? 'ring-2 ring-offset-1 ring-gray-500 scale-110' : 'hover:scale-105')}
          style={{ backgroundColor: c }} />
      ))}
      <label className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border border-gray-300"
        style={{ background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' }} title="Pick any color">
        <input type="color" value={HEX.test(value) ? value : '#6366f1'} onChange={e => onChange(e.target.value)}
          aria-label={`${label}: pick any color`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
      <div className="flex items-center gap-1 rounded-md border border-gray-200 bg-white pl-1 pr-1.5">
        <span className="h-4 w-4 rounded-sm border border-gray-200" style={{ backgroundColor: HEX.test(value) ? value : 'transparent' }} />
        <input value={text} onChange={e => setText(e.target.value)} onBlur={e => commit(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit((e.target as HTMLInputElement).value); } }}
          aria-label={`${label} HEX code`} placeholder="#6366f1" maxLength={7} spellCheck={false}
          className="w-[4.6rem] bg-transparent py-1 font-mono text-xs uppercase text-gray-700 focus:outline-none" />
      </div>
    </div>
  );
}
