'use client';

import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Loader2, Trash2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { inputCls, labelCls } from '@/components/ui/modal';
import { useAppStore } from '@/store';
import { getSeasons, getSeasonHours, saveSeasonHours, deleteSeasonHours } from '@/lib/db';
import { parseISODate, todayISO } from '@/lib/dates';
import { seasonFor } from '@/lib/season-hours';
import type { SeasonHours, WeeklyAvailability } from '@/types';
import { AvailabilityEditor } from './availability-editor';
import { RegularShiftEditor, type RegularHours } from './regular-shift-editor';

interface Season { id: string; name: string; startDate: string; endDate: string }

// Different hours for one season (e.g. intersession). Auto-Schedule uses them
// for weeks in that season and the person's usual hours the rest of the year.
// Saved on its own, separately from the rest of the employee form.
export function SeasonHoursEditor({ employee, usualAvailability, usualRegular }: {
  employee: { id: string; orgId: string };
  usualAvailability: WeeklyAvailability;
  usualRegular: RegularHours;
}) {
  const { addToast } = useAppStore();
  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [rows, setRows] = useState<SeasonHours[]>([]);
  const [seasonId, setSeasonId] = useState('');
  const [avail, setAvail] = useState<WeeklyAvailability>(usualAvailability);
  const [regular, setRegular] = useState<RegularHours>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([getSeasons(employee.orgId), getSeasonHours(employee.orgId)])
      .then(([s, h]) => {
        setSeasons(s);
        setRows(h.filter(r => r.employeeId === employee.id));
        setSeasonId((seasonFor(s, todayISO()) ?? s[s.length - 1])?.id ?? '');
      })
      .catch(e => { setSeasons([]); addToast({ type: 'error', title: 'Could not load seasons', message: e?.message }); });
  }, [employee.id, employee.orgId]);

  const saved = rows.find(r => r.seasonId === seasonId);

  // Show what's saved for the season, or start from their usual hours.
  useEffect(() => {
    setAvail(saved && Object.keys(saved.weeklyAvailability ?? {}).length ? saved.weeklyAvailability as unknown as WeeklyAvailability : usualAvailability);
    setRegular(saved ? (saved.regularHours as RegularHours) ?? {} : {});
  }, [seasonId, saved?.id]);

  async function save() {
    setBusy(true);
    try {
      const row = await saveSeasonHours({ orgId: employee.orgId, employeeId: employee.id, seasonId, weeklyAvailability: avail, regularHours: regular });
      setRows(prev => [...prev.filter(r => r.seasonId !== seasonId), row]);
      addToast({ type: 'success', title: 'Season hours saved', message: 'Auto-Schedule uses them for weeks in this season.' });
    } catch (e: any) {
      addToast({ type: 'error', title: 'Could not save season hours', message: e?.message });
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteSeasonHours(employee.id, seasonId);
      setRows(prev => prev.filter(r => r.seasonId !== seasonId));
      addToast({ type: 'info', title: 'Back to usual hours for this season' });
    } catch (e: any) {
      addToast({ type: 'error', title: 'Could not remove season hours', message: e?.message });
    } finally { setBusy(false); }
  }

  if (!seasons) return <div className="flex justify-center py-8"><Loader2 className="animate-spin text-gray-500" size={18} /></div>;
  if (!seasons.length) {
    return <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">Add a season (e.g. Intersession) under Seasons first, then set this person&apos;s hours for it here.</p>;
  }

  const season = seasons.find(s => s.id === seasonId);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-600">
        Different hours for one season, such as intersession. Weeks in that season use these; the rest of the year uses their usual hours.
      </p>
      <div>
        <label className={labelCls} htmlFor="season-pick">Season</label>
        <select id="season-pick" value={seasonId} onChange={e => setSeasonId(e.target.value)} className={inputCls}>
          {seasons.map(s => (
            <option key={s.id} value={s.id}>
              {s.name} ({format(parseISODate(s.startDate), 'MMM d')} – {format(parseISODate(s.endDate), 'MMM d, yyyy')}){rows.some(r => r.seasonId === s.id) ? ' · custom hours' : ''}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-gray-500">
          {saved ? `Custom hours are set for ${season?.name}.` : `Using usual hours for ${season?.name}. Change them below and save to set custom hours.`}
        </p>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">Availability this season</p>
        <AvailabilityEditor value={avail} onChange={setAvail} />
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">Regular shift this season</p>
        {Object.keys(usualRegular).length > 0 && !Object.keys(regular).length && (
          <p className="mb-2 text-xs text-gray-500">Leave empty to keep their usual regular shift.</p>
        )}
        <RegularShiftEditor value={regular} onChange={setRegular} />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
        {saved && (
          <Button variant="secondary" size="sm" leftIcon={<Trash2 size={13} />} onClick={remove} disabled={busy}>Use usual hours</Button>
        )}
        <Button variant="primary" size="sm" leftIcon={<Save size={13} />} onClick={save} loading={busy} disabled={!seasonId}>
          Save {season?.name ?? 'season'} hours
        </Button>
      </div>
    </div>
  );
}
