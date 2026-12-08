'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

// Renders children at the end of <body>, outside every page layout, so an
// overlay always covers the whole screen whatever page opens it. Overlays
// only open after a click, so there is nothing to render on the server.
export function Portal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
