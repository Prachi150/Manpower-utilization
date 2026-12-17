import type { Range } from '@/types/workforce';

/**
 * LG's manpower rule, from "Manpower Utilization Calculation.xlsx":
 *
 *   Logic sheet:  Total test time         = Σ standard time of each test
 *                 Actual productive time  = shift − lunch/tea/morning meeting   (480 − 75 = 405 min a day)
 *                 Manpower utilization    = total test time ÷ actual productive time
 *
 *   Time Calculation sheet (14 Dec 2026 version): each kind of test's step times for 5 samples:
 *   sample preparation, setup and loading, monitoring (30), unloading, measurement and inspection,
 *   result analysis, report preparation and upload.
 *
 *   Samples: up to 5 samples, the sheet's times as they are. Above 5, every step grows per sample
 *   (its time ÷ 5 × samples; the sheet's "Unit Time for prep" and "Multiplier per unit" columns)
 *   except monitoring, which stays 30 min: a test is checked every 4 hours, twice in an 8-hour shift.
 *
 *   RTMS test names are free text, so each sheet row lists the words that identify it; a test whose
 *   name matches no row takes the sheet's last row, Zero Hour Test.
 *
 * Every value can be changed in dashboard-config.json ("utilization").
 */

/** One test's step times in minutes, for the sheet's 5 samples (Time Calculation columns D and G–M). */
export interface TestSteps {
  preparation: number;
  setupLoading: number;
  /** Stays the same whatever the number of samples. */
  monitoring: number;
  unloading: number;
  measurement: number;
  analysis: number;
  report: number;
  upload: number;
}
export const STEP_KEYS = ['preparation', 'setupLoading', 'monitoring', 'unloading', 'measurement', 'analysis', 'report', 'upload'] as const;

export interface StandardTime {
  /** The test as named in the Time Calculation sheet. */
  test: string;
  /**
   * Words that identify the test in an RTMS test name, matched at the start of a word, ignoring case
   * and punctuation ("&" reads as "and"): "burst" matches "Bursting Pressure Test".
   */
  match: string[];
  steps: TestSteps;
}

export interface UtilizationRule {
  /** Samples the step times are for (the sheet's 5). Fewer samples take the same time. */
  baseSamples: number;
  /** The row for a test whose name matches no row (the sheet's last row, Zero Hour Test). */
  defaultTest: string;
  /** Shift length in minutes. */
  shiftMinutes: number;
  /** Lunch, tea and morning meeting, in minutes, taken off the shift. */
  breakMinutes: number;
  /** Days of the week people work: 0 = Sunday … 6 = Saturday. */
  workingDays: number[];
  /** Time Calculation sheet rows, most specific first; the first row that matches a test name wins. */
  standardTimes: StandardTime[];
}

/** The columns most rows share: setup 10, monitoring 30, unloading 10, measurement 12, analysis 10, report 15, upload 5. */
const row = (test: string, preparation: number, match: string[], other: Partial<TestSteps> = {}): StandardTime => ({
  test,
  match,
  steps: { preparation, setupLoading: 10, monitoring: 30, unloading: 10, measurement: 12, analysis: 10, report: 15, upload: 5, ...other },
});

/**
 * The Time Calculation sheet, row by row. Rows that share words are ordered so the specific one
 * wins: Heat & Cold before Heat / Cold Resistance, ESCR before Stress Resistance, Salt Spray before
 * Cyclic Corrosion. Zero Hour Test stays last: it is also the default.
 */
export const TIME_CALCULATION_SHEET: StandardTime[] = [
  row('Heat & Cold', 8, ['hot and cold', 'heat and cold', 'cold and heat', 'hot cold', 'heat cold', 'cold heat', 'thermal cycl']),
  row('Thermal Shock Test', 10, ['thermal shock', 'heat shock']),
  row('THB Test', 10, ['thb', 'temperature and humidity', 'temp and humidity', 'temperature humidity bias'], { analysis: 20 }),
  row('Boiling Water Test', 8, ['boiling', 'hot water']),
  row('Heat Resistance', 8, ['heat resist']),
  row('Cold Resistance', 8, ['cold resist']),
  row('UV Test', 10, ['uv', 'ultraviolet', 'ultra violet']),
  row('Salt Spray Test (SST)', 8, ['salt spray', 'sst', 'swaat']),
  row('Cyclic Corrosion Test (CCT)', 8, ['cyclic corrosion', 'cct', 'corrosion']),
  row('Vibration Test', 6, ['vibration']),
  row('Tensile Strength', 5, ['tensile', 'yield strength']),
  row('Elongation', 5, ['elongation']),
  row('Burst Test', 12, ['burst']),
  row('Fatigue Test', 12, ['fatigue']),
  row('Chemical Resistance Test', 5, ['chemical', 'acid', 'alkal', 'solvent', 'detergent', 'bleach', 'softener']),
  row('Tape Test', 6, ['tape', 'cross cut', 'adhesion', 'adhesive', 'peel']),
  row('Sharp Edge Test', 5, ['sharp edge']),
  row('Screw Abrasion Test', 4, ['screw abrasion', 'abrasion']),
  row('Incision Test', 10, ['incision']),
  row('ESCR Test', 15, ['escr', 'environmental stress']),
  row('Stress Resistance Test', 15, ['stress resist']),
  row('Inflammability Test', 6, ['inflammab', 'flammab', 'flame']),
  row('Double speed continuous test', 5, ['double speed']),
  row('Zero Hour Test', 7, ['zero hour']),
];

export const LOGIC_SHEET_RULE: UtilizationRule = {
  baseSamples: 5,
  defaultTest: 'Zero Hour Test',
  shiftMinutes: 480,
  breakMinutes: 75,
  workingDays: [1, 2, 3, 4, 5, 6],
  standardTimes: TIME_CALCULATION_SHEET,
};

/** Lower case, "&" as "and", punctuation as spaces: "Hot & Cold  cycle-test" → " hot and cold cycle test ". */
const words = (s: string) => ` ${s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** The sheet row a test name matches, or null. */
export function matchRow(testName: string, rule: UtilizationRule): StandardTime | null {
  const name = words(testName);
  return rule.standardTimes.find((r) => r.match.some((m) => words(m).trim() && name.includes(' ' + words(m).trim()))) ?? null;
}

/** A row's minutes for a number of samples: monitoring as it is, every other step ÷ base samples × samples (never fewer than the base). */
export function rowMinutes(steps: TestSteps, samples: number, baseSamples: number): number {
  const perSample = STEP_KEYS.reduce((sum, k) => sum + (k === 'monitoring' ? 0 : steps[k]), 0);
  return steps.monitoring + (perSample * Math.max(samples, baseSamples)) / baseSamples;
}

export interface TestStandard {
  minutes: number;
  /** The sheet row used. */
  test: string;
  /** False: the name matched no row, so the default row (Zero Hour Test) was used. */
  matched: boolean;
  /** Samples the time is for: the test's sample quantity, at least the base 5. */
  samples: number;
}

/** A test's standard minutes from its sheet row and sample quantity (missing = the base 5). */
export function standardTimeFor(test: { testName: string; sampleQuantity?: number | null }, rule: UtilizationRule): TestStandard {
  const hit = matchRow(test.testName, rule);
  const r = hit ?? rule.standardTimes.find((x) => x.test === rule.defaultTest) ?? rule.standardTimes[rule.standardTimes.length - 1];
  const samples = Math.max(rule.baseSamples, test.sampleQuantity && test.sampleQuantity > 0 ? Math.ceil(test.sampleQuantity) : 0);
  return { minutes: r ? rowMinutes(r.steps, samples, rule.baseSamples) : 0, test: r?.test ?? '', matched: !!hit, samples };
}

/** LG's colour logic: more than 80% green, 60–80% yellow, less than 60% red (on the whole percentage shown). */
export type UtilizationBand = 'green' | 'yellow' | 'red';
export const BAND_LIMITS = { green: 80, yellow: 60 } as const;
export type BandLimits = { green: number; yellow: number };
export function utilizationBand(percent: number, limits: BandLimits = BAND_LIMITS): UtilizationBand {
  const p = Math.round(percent);
  return p > limits.green ? 'green' : p >= limits.yellow ? 'yellow' : 'red';
}

/** Productive minutes in one working day (480 − 75 = 405 with the Logic sheet's values). */
export const productiveMinutesPerDay = (rule: UtilizationRule) => Math.max(0, rule.shiftMinutes - rule.breakMinutes);

/** Working days the range touches, by the browser's local calendar (IST for LG's users). */
export function workingDaysIn(range: Range, workingDays: readonly number[]): number {
  if (!(range.end >= range.start)) return 0;
  const wanted = new Set(workingDays);
  const d = new Date(range.start);
  d.setHours(0, 0, 0, 0);
  let n = 0;
  for (; d.getTime() <= range.end; d.setDate(d.getDate() + 1)) if (wanted.has(d.getDay())) n++;
  return n;
}

export interface Utilization {
  /** Tests with work in the range: started, running on a working day, or ended in it. */
  testsCounted: number;
  /** How many of those matched a Time Calculation row by name (the rest took the default row). */
  testsMatched: number;
  /** Work time in the range, in hours: standard test time + other tasks' hours. */
  assignedHours: number;
  /** Standard test time in the range, in hours. */
  testHours: number;
  /** Hours of other tasks (the manpower form) in the range. */
  otherHours: number;
  /** Productive hours available in the range. */
  totalHours: number;
  /** Working days in the range (at least 1, so a Sunday-only range is treated as one day). */
  workingDays: number;
  /** Test time ÷ productive time × 100. Not capped: above 100% means more work than productive time. */
  percent: number;
}

/** Steps done when a test starts, and when it ends; monitoring is the rest, done every working day it runs. */
export const START_STEPS = ['preparation', 'setupLoading'] as const;
export const END_STEPS = ['unloading', 'measurement', 'analysis', 'report', 'upload'] as const;

/**
 * A test's standard minutes that fall in the range (user, 16 Dec 2026), split over its life:
 *   start day        sample preparation + setup & loading
 *   each working day monitoring (30 min: a check every 4 hours of an 8-hour shift) while it runs
 *   end day          unloading + measurement & inspection + result analysis + report + upload
 * Start and end steps grow with samples above the base (as rowMinutes); monitoring does not.
 * A test that starts and ends on one working day counts its whole standard time.
 */
export function minutesInRange(
  test: { start: number; end: number; testName: string; sampleQuantity?: number | null },
  range: Range,
  rule: UtilizationRule = LOGIC_SHEET_RULE,
): { minutes: number; standard: TestStandard } {
  const standard = standardTimeFor(test, rule);
  const hit = matchRow(test.testName, rule);
  const row = hit ?? rule.standardTimes.find((x) => x.test === rule.defaultTest) ?? rule.standardTimes[rule.standardTimes.length - 1];
  if (!row) return { minutes: 0, standard };
  const scale = standard.samples / rule.baseSamples;
  const sum = (keys: readonly (keyof TestSteps)[]) => keys.reduce((m, k) => m + row.steps[k], 0) * scale;
  const end = Math.max(test.start, test.end);
  const within = (t: number) => t >= range.start && t <= range.end;
  let minutes = 0;
  if (within(test.start)) minutes += sum(START_STEPS);
  if (within(end)) minutes += sum(END_STEPS);
  const from = Math.max(test.start, range.start);
  const to = Math.min(end, range.end);
  if (to >= from) minutes += row.steps.monitoring * workingDaysIn({ start: from, end: to }, rule.workingDays);
  return { minutes, standard };
}

/**
 * The one place utilization is defined: the standard minutes of the person's tests that fall in the
 * range (minutesInRange), plus the hours they logged in the manpower form for other work in the
 * range (user, 17 Dec 2026: counted as entered, never capped), divided by the range's productive
 * minutes (working days × (shift − breaks)).
 */
export function utilization(
  tests: readonly { start: number; end: number; testName: string; sampleQuantity?: number | null }[],
  range: Range,
  rule: UtilizationRule = LOGIC_SHEET_RULE,
  otherHours = 0,
): Utilization {
  const counted = tests.map((t) => minutesInRange(t, range, rule)).filter((t) => t.minutes > 0);
  const testsCounted = counted.length;
  const testMinutes = counted.reduce((sum, t) => sum + t.minutes, 0);
  const other = Number.isFinite(otherHours) && otherHours > 0 ? otherHours : 0;
  const minutes = testMinutes + other * 60;
  const workingDays = Math.max(1, workingDaysIn(range, rule.workingDays));
  const productive = workingDays * productiveMinutesPerDay(rule);
  return {
    testsCounted,
    testsMatched: counted.filter((t) => t.standard.matched).length,
    assignedHours: minutes / 60,
    testHours: testMinutes / 60,
    otherHours: other,
    totalHours: productive / 60,
    workingDays,
    percent: productive ? (minutes / productive) * 100 : 0,
  };
}

/** Calendar days loaded before a range's end for the trend: covers 7 working days for any week of 4+ working days. */
export const TREND_LOOKBACK_DAYS = 14;

/** The last `n` working days up to the day `end` falls on (oldest first), each from 00:00 to 23:59:59.999 local time. */
export function lastWorkingDays(end: number, workingDays: readonly number[], n = 7): Range[] {
  const wanted = new Set(workingDays);
  const out: Range[] = [];
  const d = new Date(end);
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i < TREND_LOOKBACK_DAYS && out.length < n; i++, d.setDate(d.getDate() - 1)) {
    if (!wanted.has(d.getDay())) continue;
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    out.unshift({ start: d.getTime(), end: next.getTime() - 1 });
  }
  return out;
}
