/* Display formats. Times show in the browser's zone (IST for LG's users). */
import type { PersonSummary } from '@/types/workforce';
import { productiveMinutesPerDay, rowMinutes, type TestStandard, type UtilizationRule } from './utilization';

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

/** Shift hours, lunch/tea/meeting hours and the productive hours left, for the range: 80 h − 12.5 h = 67.5 h. */
export function shiftHours(s: Pick<PersonSummary, 'workingDays'>, rule: UtilizationRule) {
  return {
    shift: (s.workingDays * rule.shiftMinutes) / 60,
    breaks: (s.workingDays * Math.min(rule.breakMinutes, rule.shiftMinutes)) / 60,
    productive: (s.workingDays * productiveMinutesPerDay(rule)) / 60,
  };
}

/** A test's standard time for its label and tooltip: "Std 174 min · 10 samples", "UV Test, 10 samples: 30 min monitoring + 72 min × 10 ÷ 5". */
export function standardLabel(st: TestStandard, rule: UtilizationRule): { text: string; title: string } {
  const row = rule.standardTimes.find((r) => r.test === st.test);
  const perSample = row ? Math.round((rowMinutes(row.steps, rule.baseSamples, rule.baseSamples) - row.steps.monitoring) * 10) / 10 : 0;
  const more = st.samples > rule.baseSamples;
  const text = `Std ${Math.round(st.minutes)} min${more ? ` · ${st.samples} samples` : ''}${st.matched ? '' : ' · default'}`;
  const source = st.matched ? `Time Calculation sheet: ${st.test}` : `Not in the Time Calculation sheet, so timed as ${st.test} (the default)`;
  const how = more
    ? `${st.samples} samples: ${row?.steps.monitoring ?? 0} min monitoring + ${perSample} min for the other steps × ${st.samples} ÷ ${rule.baseSamples}`
    : `up to ${rule.baseSamples} samples: the sheet's time as it is`;
  return { text, title: `${source}; ${how} = ${Math.round(st.minutes * 10) / 10} min` };
}

/** How a person's utilization was worked out, for a tooltip: "4 tests started in this range = 5.7 h standard time (3 timed from …), of 47.3 h productive (…)". */
export function utilizationWorking(s: Pick<PersonSummary, 'testsCounted' | 'testsMatched' | 'assignedHours' | 'totalHours'>, rule: UtilizationRule): string {
  const perDay = productiveMinutesPerDay(rule);
  const days = perDay ? Math.round((s.totalHours * 60) / perDay) : 0;
  return (
    `${s.testsCounted} test${s.testsCounted === 1 ? '' : 's'} started in this range = ${fmtHours(s.assignedHours)} standard time ` +
    `(${s.testsMatched} matched to the Time Calculation sheet, ${s.testsCounted - s.testsMatched} not listed there and timed as ${rule.defaultTest}), ` +
    `of ${fmtHours(s.totalHours)} productive (${days} working day${days === 1 ? '' : 's'} × ${perDay} min: ${rule.shiftMinutes} min shift − ${rule.breakMinutes} min lunch, tea and meeting)`
  );
}
