/* Display formats. Times show in the browser's zone (IST for LG's users). */

const HOUR = 3_600_000;

export const fmtDateTime = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

export const fmtDay = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

/** 0.5 h, 15.5 h, 24 h, 312 h */
export function fmtHours(h: number): string {
  const r = h >= 100 ? Math.round(h) : Math.round(h * 10) / 10;
  return `${r} h`;
}

/** A test's length: "45 min", "6 h", "21 d". */
export function fmtSpan(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (ms < 48 * HOUR) return `${Math.round((ms / HOUR) * 10) / 10} h`;
  return `${Math.round(ms / (24 * HOUR))} d`;
}

export const fmtPercent = (p: number) => `${Math.round(p)}%`;

/** "Today · 2 Nov" or "Previous Month · 1 Oct – 31 Oct" */
export function rangeLabel(r: { start: Date; end: Date; presetLabel: string }): string {
  const same = r.start.toDateString() === r.end.toDateString();
  return `${r.presetLabel} · ${fmtDay(r.start.getTime())}${same ? '' : ` – ${fmtDay(r.end.getTime())}`}`;
}

/** A test type as stored in LG's test logs, written for people: "testPlan" → "Test Plan"; "MP" and "Reliability" stay. */
export const fmtTestType = (raw: string) =>
  raw
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** A stable avatar colour per person. */
const AVATAR = ['bg-pink-500', 'bg-emerald-600', 'bg-orange-500', 'bg-indigo-500', 'bg-purple-500', 'bg-rose-500', 'bg-cyan-600', 'bg-teal-600', 'bg-blue-500', 'bg-violet-500', 'bg-fuchsia-500', 'bg-lime-600', 'bg-amber-600'];
export function avatarColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return AVATAR[Math.abs(h) % AVATAR.length];
}
