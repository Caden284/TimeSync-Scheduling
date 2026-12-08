'use client';

import { useEffect, useState } from 'react';
import { MapPin, Plus, Trash2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { AddLocationModal } from '@/components/locations/add-location-modal';
import { useAppStore } from '@/store';
import { useAuth } from '@/context/auth-context';
import { deleteLocation, getDepartments, getLocations } from '@/lib/db';
import { SectionHeader, SettingsCard } from './parts';

// Buildings or branches; shifts and departments can name one.
export function LocationsSection() {
  const { addToast } = useAppStore();
  const { profile } = useAuth();
  const [locations, setLocations] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!profile?.orgId) return;
    Promise.all([getLocations(profile.orgId), getDepartments(profile.orgId)])
      .then(([locs, depts]) => { setLocations(locs); setDepartments(depts); })
      .catch(() => addToast({ type: 'error', title: 'Failed to load locations' }))
      .finally(() => setLoading(false));
  }, [profile?.orgId]);

  async function remove(loc: any) {
    if (!(await confirmDialog({ title: `Delete ${loc.name}?`, message: 'Shifts and departments at this location keep their details but lose the location.', confirmLabel: 'Delete', danger: true }))) return;
    setBusy(loc.id);
    try {
      await deleteLocation(loc.id);
      setLocations(prev => prev.filter(l => l.id !== loc.id));
    } catch (e: any) {
      addToast({ type: 'error', title: 'Could not delete location', message: e?.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <SectionHeader title="Locations" desc="Buildings or branches your team works at. Most single-site teams only need one." />
      <SettingsCard>
        <div className="flex justify-end">
          <Button variant="primary" size="sm" onClick={() => setAdding(true)} leftIcon={<Plus size={13} />}>Add location</Button>
        </div>
        {loading ? (
          <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-indigo-500" /></div>
        ) : locations.length === 0 ? (
          <p className="text-sm text-gray-600">No locations yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100 -mx-1">
            {locations.map(loc => {
              const depts = departments.filter(d => d.locationId === loc.id);
              return (
                <li key={loc.id} className="flex items-center gap-3 px-1 py-2.5">
                  <MapPin size={15} className="text-indigo-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900 truncate">{loc.name}</p>
                    <p className="text-xs text-gray-600 truncate">
                      {[loc.city, loc.state].filter(Boolean).join(', ') || 'No address'}
                      {depts.length > 0 && ` · ${depts.map(d => d.name).join(', ')}`}
                    </p>
                  </div>
                  <button onClick={() => remove(loc)} disabled={busy !== null} aria-label={`Delete ${loc.name}`}
                    className="p-1 rounded-md text-gray-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-40">
                    {busy === loc.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SettingsCard>
      {adding && (
        <AddLocationModal onClose={() => setAdding(false)}
          onSaved={loc => { setLocations(prev => [...prev, loc]); addToast({ type: 'success', title: 'Location added' }); }} />
      )}
    </>
  );
}
