'use client';

import { useEffect } from 'react';
import { useOrgData } from '@/lib/org-data';
import { AUTO_THEME, applyTheme, resolveTheme } from '@/lib/themes';

const KEY = 'timesync-theme';

// Applies the organization's theme (Settings → Organization). Before the
// organization has loaded, the last theme used on this device is shown, so
// pages don't flash a different colour on every visit.
export function ThemeApplier() {
  const { org } = useOrgData();

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* storage blocked */ }
    applyTheme(resolveTheme(saved ?? AUTO_THEME));
  }, []);

  useEffect(() => {
    if (!org) return;
    const setting = org.theme ?? AUTO_THEME;
    applyTheme(resolveTheme(setting));
    try { localStorage.setItem(KEY, setting); } catch { /* storage blocked */ }
  }, [org?.theme]);

  return null;
}
