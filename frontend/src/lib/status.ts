import type { StatusDef, StatusKey } from '@/types/workforce';

/** Every status the dashboard can show, in lifecycle order (the board's left-to-right order). */
export const STATUS_DEFS: StatusDef[] = [
  { key: 'scheduled', label: 'Scheduled', color: 'bg-orange-400' },
  { key: 'notStarted', label: 'Not Started', color: 'bg-slate-400' },
  { key: 'inProgress', label: 'In Progress', color: 'bg-yellow-400' },
  { key: 'downtime', label: 'Downtime', color: 'bg-amber-700' },
  { key: 'completed', label: 'Completed', color: 'bg-emerald-500' },
  { key: 'cancelled', label: 'Cancelled', color: 'bg-red-500' },
];

/**
 * Statuses classifyTest() can produce. Not Started, Downtime and Cancelled have no source in the
 * test logs yet (see iosense.md §4). To add one: give it a rule in classifyTest(), list it here,
 * then add it to "statuses" in dashboard-config.json.
 */
export const SUPPORTED_STATUSES: StatusKey[] = ['scheduled', 'inProgress', 'completed'];

/** Statuses to show: those in the config that classifyTest() supports, in lifecycle order. */
export function shownStatuses(configured?: readonly string[]): StatusDef[] {
  const wanted = new Set(configured?.length ? configured : SUPPORTED_STATUSES);
  return STATUS_DEFS.filter((s) => wanted.has(s.key) && SUPPORTED_STATUSES.includes(s.key));
}

/**
 * LG's status rule, as in Chamber Utilisation (adapter.ts toTestRun) and LG's own chamber pages:
 * a stored "Completed" is trusted; otherwise the dates decide. A stored "Not Started" or
 * "In Progress" whose end has passed is Completed, because the stored label lags.
 */
export function classifyTest(stored: string, start: number, end: number, now: number): StatusKey {
  if (stored === 'Completed' || end <= now) return 'completed';
  if (start <= now) return 'inProgress';
  return 'scheduled';
}
