// Per-season hours: during a season such as intersession an employee can have
// a different availability and regular shift. Pure helpers shared by the
// browser and the server routes.

export interface SeasonRange { id: string; startDate: string; endDate: string }
export interface SeasonHoursRow { employeeId: string; seasonId: string; weeklyAvailability?: unknown; regularHours?: unknown }

const isSet = (v: unknown) => !!v && typeof v === 'object' && Object.keys(v as object).length > 0;

// The season a date falls in. When seasons overlap (a short intersession
// inside a long semester) the one that started last wins.
export function seasonFor<S extends SeasonRange>(seasons: S[], date: string): S | null {
  return seasons
    .filter(s => s.startDate <= date && date <= s.endDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
}

// Employees with their season hours swapped in. Only the parts set for the
// season are replaced; the rest stay as their usual hours.
export function withSeasonHours<E extends { id: string; weeklyAvailability?: unknown; regularHours?: unknown }>(
  employees: E[], rows: SeasonHoursRow[], seasonId: string | null | undefined,
): E[] {
  if (!seasonId) return employees;
  const mine = new Map(rows.filter(r => r.seasonId === seasonId).map(r => [r.employeeId, r]));
  return employees.map(e => {
    const r = mine.get(e.id);
    if (!r) return e;
    return {
      ...e,
      ...(isSet(r.weeklyAvailability) ? { weeklyAvailability: r.weeklyAvailability } : {}),
      ...(isSet(r.regularHours) ? { regularHours: r.regularHours } : {}),
    };
  });
}
