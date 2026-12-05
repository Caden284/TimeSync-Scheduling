'use client';

import { useState } from 'react';
import { ColorField } from './color-field';

// A colored dot that opens a picker (swatches, any color, or a HEX code) to
// change an existing item's color.
export function ColorDot({ color, onChange, label }: { color: string; onChange: (hex: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(color);
  // Saved once, on Done, rather than on every move of the picker.
  const close = () => { setOpen(false); if (draft !== color) onChange(draft); };
  return (
    <span className="relative shrink-0">
      <button type="button" onClick={() => (open ? close() : (setDraft(color), setOpen(true)))} aria-label={`Change color of ${label}`} aria-expanded={open}
        className="block h-4 w-4 rounded-full ring-offset-1 hover:ring-2 hover:ring-gray-300" style={{ backgroundColor: open ? draft : color }} />
      {open && (
        <span className="absolute left-0 top-6 z-30 block w-72 rounded-lg border border-gray-200 bg-white p-3 shadow-lg">
          <ColorField value={draft} onChange={setDraft} label={label} />
          <button type="button" onClick={close} className="mt-2 text-xs font-medium text-indigo-600 hover:underline">Done</button>
        </span>
      )}
    </span>
  );
}
