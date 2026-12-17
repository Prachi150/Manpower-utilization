import { DEFAULT_OTHER_WORK, formLabel, type OtherWorkConfig } from './otherWork';
import { parseStandardTimes } from './runtimeConfig';
import { clean, norm } from './text';
import { BAND_LIMITS, LOGIC_SHEET_RULE, STEP_KEYS, rowMinutes, type StandardTime, type TestSteps, type UtilizationRule } from './utilization';

/**
 * The settings LG edits on the Settings page (/settings) and keeps in IOsense UserConfig
 * (services/iosense/userConfig.ts). The dashboard does not read them yet: toUtilizationRule() and
 * the people choice are ready for when it is connected. Until then the dashboard keeps using
 * dashboard-config.json.
 */

/** The UserConfig record's configType: one record of this type per IOsense user. */
export const SETTINGS_CONFIG_TYPE = 'manpowerDashboardSettings';
export const SETTINGS_VERSION = 1;

/** The default entry's name: it times every test whose name matches no row. */
export const DEFAULT_ENTRY_NAME = 'Other tests';

export interface BreakItem {
  label: string;
  minutes: number;
}

/** One value of the manpower form's people dropdown, and who it is on the dashboard. */
export interface FormPerson {
  /** The value the form stores (D1), e.g. "yadwinderSingh". Must match the form exactly. */
  value: string;
  /** The name the form shows for it; the dashboard matches it to the contact list when no contact is picked. */
  label: string;
  /** The contact ID it is tied to; "" = find the person by the label. */
  contactId: string;
}

export interface DashboardSettings {
  version: typeof SETTINGS_VERSION;
  shift: {
    /** "HH:MM", 24-hour. An end at or before the start is the next day (a night shift). */
    start: string;
    end: string;
    /** Taken off the shift: lunch, tea, the morning meeting… */
    breaks: BreakItem[];
    /** 0 = Sunday … 6 = Saturday. */
    workingDays: number[];
  };
  utilization: {
    /** Colours: more than `green` % is green, from `yellow` % up to `green` % yellow, below `yellow` % red. */
    bands: { green: number; yellow: number };
    /** Samples the standard times are for (5). Above it every step but monitoring grows per sample. */
    baseSamples: number;
    /** Step times for a test whose name matches no row (its own entry, not a sheet row). */
    defaultSteps: TestSteps;
    /** The Time Calculation sheet, most specific row first. */
    standardTimes: StandardTime[];
  };
  people: {
    /** "all": everyone in the lab list; "selected": only `contactIds`. */
    mode: 'all' | 'selected';
    /** Primary contact IDs of the people shown when mode is "selected". */
    contactIds: string[];
  };
  /** The manpower form (lib/otherWork.ts): its dropdown values and who each is. */
  otherWork: {
    people: FormPerson[];
  };
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const toMinutes = (t: string) => {
  const m = t.match(TIME);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const fromMinutes = (m: number) => {
  const d = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}`;
};

/** Minutes from start to end; an end at or before the start runs into the next day. Null for an invalid time. */
export function shiftLength(start: string, end: string): number | null {
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s == null || e == null) return null;
  return e > s ? e - s : e + 1440 - s;
}

export const breakTotal = (breaks: readonly BreakItem[]) => breaks.reduce((sum, b) => sum + (Number.isFinite(b.minutes) ? b.minutes : 0), 0);

/** Productive minutes in a working day: shift − breaks (never below 0). */
export function productiveMinutes(s: DashboardSettings['shift']): number {
  return Math.max(0, (shiftLength(s.start, s.end) ?? 0) - breakTotal(s.breaks));
}

/** A test row's minutes for the base samples: the sum of its eight steps. */
export const rowTotal = (row: StandardTime, baseSamples: number) => rowMinutes(row.steps, baseSamples, baseSamples);

/** The steps of the row the dashboard uses for tests not listed today (Zero Hour Test), as the default entry's start. */
function stepsOfDefault(rule: UtilizationRule): TestSteps {
  const row = rule.standardTimes.find((r) => r.test === rule.defaultTest) ?? rule.standardTimes[rule.standardTimes.length - 1];
  return row ? { ...row.steps } : { preparation: 0, setupLoading: 0, monitoring: 0, unloading: 0, measurement: 0, analysis: 0, report: 0, upload: 0 };
}

/**
 * Defaults: today's dashboard values (dashboard-config.json, else the workbook). The shift start is
 * not in the workbook: 09:00 is a placeholder, and the end follows from the configured shift length.
 * The default entry starts with the times the dashboard uses for tests not listed (Zero Hour Test's).
 */
/** The form's dropdown rows from dashboard-config.json: its labels, plus any override to a contact ID. */
export function formPeopleOf(cfg: Pick<OtherWorkConfig, 'labels' | 'people'>): FormPerson[] {
  const values = [...new Set([...Object.keys(cfg.labels), ...Object.keys(cfg.people)].map(clean).filter(Boolean))];
  return values.map((value) => ({ value, label: formLabel(value, cfg.labels), contactId: clean(cfg.people[value]) }));
}

export function defaultSettings(
  rule: UtilizationRule = LOGIC_SHEET_RULE,
  bands: { green: number; yellow: number } = BAND_LIMITS,
  otherWork: Pick<OtherWorkConfig, 'labels' | 'people'> = DEFAULT_OTHER_WORK,
): DashboardSettings {
  const start = '09:00';
  return {
    version: SETTINGS_VERSION,
    shift: {
      start,
      end: fromMinutes(toMinutes(start)! + rule.shiftMinutes),
      breaks: [{ label: 'Lunch, tea and morning meeting', minutes: rule.breakMinutes }],
      workingDays: [...rule.workingDays],
    },
    utilization: {
      bands: { green: bands.green, yellow: bands.yellow },
      baseSamples: rule.baseSamples,
      defaultSteps: stepsOfDefault(rule),
      standardTimes: rule.standardTimes.map((r) => ({ test: r.test, match: [...r.match], steps: { ...r.steps } })),
    },
    people: { mode: 'all', contactIds: [] },
    otherWork: { people: formPeopleOf(otherWork) },
  };
}

/** The settings as the dashboard ties form values to people: labels for the auto-match, overrides to a contact ID. */
export function toOtherWorkMaps(s: DashboardSettings): Pick<OtherWorkConfig, 'labels' | 'people'> {
  const labels: Record<string, string> = {};
  const people: Record<string, string> = {};
  for (const r of s.otherWork.people) {
    const value = clean(r.value);
    if (!value) continue;
    labels[value] = clean(r.label) || formLabel(value, {});
    if (clean(r.contactId)) people[value] = clean(r.contactId);
  }
  return { labels, people };
}

/**
 * For when the dashboard is connected: the settings as the rule utilization() takes. The default
 * entry becomes a last row with no match words, so it never matches a name and only times the rest.
 */
export function toUtilizationRule(s: DashboardSettings): UtilizationRule {
  return {
    baseSamples: s.utilization.baseSamples,
    defaultTest: DEFAULT_ENTRY_NAME,
    shiftMinutes: shiftLength(s.shift.start, s.shift.end) ?? 0,
    breakMinutes: breakTotal(s.shift.breaks),
    workingDays: [...s.shift.workingDays].sort((a, b) => a - b),
    standardTimes: [...s.utilization.standardTimes, { test: DEFAULT_ENTRY_NAME, match: [], steps: s.utilization.defaultSteps }],
  };
}

const num = (v: unknown, fallback: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * A stored record's config → settings. Anything missing or malformed takes the default, so a record
 * saved by an older version, or edited by hand, still loads.
 */
export function parseSettings(json: unknown, defaults: DashboardSettings = defaultSettings()): DashboardSettings {
  const j = obj(json);
  const shift = obj(j.shift);
  const util = obj(j.utilization);
  const bands = obj(util.bands);
  const people = obj(j.people);
  const time = (v: unknown, fallback: string) => (typeof v === 'string' && TIME.test(v) ? v : fallback);
  const breaks = Array.isArray(shift.breaks)
    ? shift.breaks.flatMap((b): BreakItem[] => {
        const o = obj(b);
        const minutes = num(o.minutes, -1, 0, 1440);
        return typeof o.label === 'string' && minutes >= 0 ? [{ label: o.label.trim(), minutes }] : [];
      })
    : defaults.shift.breaks;
  const days = Array.isArray(shift.workingDays) ? [...new Set(shift.workingDays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
  const rows = parseStandardTimes(
    // Stored rows keep the step object; the config-file format has the steps flat. Both are read.
    Array.isArray(util.standardTimes) ? util.standardTimes.map((r) => ({ ...obj(r), ...obj(obj(r).steps) })) : undefined,
    defaults.utilization.standardTimes,
  );
  const stored = obj(util.defaultSteps);
  const steps = Object.fromEntries(STEP_KEYS.map((k) => [k, num(stored[k], -1, 0, 1440)])) as unknown as TestSteps;
  // A record from before the default had its own entry named a row instead (defaultTest).
  const legacy = typeof util.defaultTest === 'string' ? rows.find((r) => r.test === util.defaultTest) : undefined;
  const defaultSteps = STEP_KEYS.every((k) => steps[k] >= 0) ? steps : legacy ? { ...legacy.steps } : { ...defaults.utilization.defaultSteps };
  const ids = Array.isArray(people.contactIds) ? [...new Set(people.contactIds.filter((x): x is string => typeof x === 'string' && x.trim() !== ''))] : [];
  const form = obj(j.otherWork);
  const formPeople = Array.isArray(form.people)
    ? form.people.flatMap((r): FormPerson[] => {
        const o = obj(r);
        const value = typeof o.value === 'string' ? clean(o.value) : '';
        return value ? [{ value, label: typeof o.label === 'string' && clean(o.label) ? clean(o.label) : formLabel(value, {}), contactId: typeof o.contactId === 'string' ? clean(o.contactId) : '' }] : [];
      })
    : defaults.otherWork.people.map((r) => ({ ...r }));
  return {
    version: SETTINGS_VERSION,
    shift: {
      start: time(shift.start, defaults.shift.start),
      end: time(shift.end, defaults.shift.end),
      breaks,
      workingDays: days.length ? days.sort((a, b) => a - b) : defaults.shift.workingDays,
    },
    utilization: {
      bands: { green: num(bands.green, defaults.utilization.bands.green, 0, 1000), yellow: num(bands.yellow, defaults.utilization.bands.yellow, 0, 1000) },
      baseSamples: Number.isInteger(util.baseSamples) ? num(util.baseSamples, defaults.utilization.baseSamples, 1, 1000) : defaults.utilization.baseSamples,
      defaultSteps,
      standardTimes: rows,
    },
    people: { mode: people.mode === 'selected' ? 'selected' : 'all', contactIds: ids },
    otherWork: { people: formPeople },
  };
}

/** What stops a save, worded for the page. Empty = fine. */
export function settingsProblems(s: DashboardSettings): string[] {
  const out: string[] = [];
  const length = shiftLength(s.shift.start, s.shift.end);
  if (length == null) out.push('Shift start and end must be times, e.g. 09:00.');
  else if (length === 1440 && s.shift.start === s.shift.end) out.push('Shift start and end are the same time.');
  if (s.shift.breaks.some((b) => !b.label.trim())) out.push('Every break needs a name.');
  if (s.shift.breaks.some((b) => !Number.isFinite(b.minutes) || b.minutes < 0)) out.push('Break minutes must be 0 or more.');
  if (length != null && breakTotal(s.shift.breaks) >= length) out.push('Breaks must be shorter than the shift.');
  if (!s.shift.workingDays.length) out.push('Pick at least one working day.');
  const { green, yellow } = s.utilization.bands;
  if (!(Number.isFinite(green) && Number.isFinite(yellow) && yellow >= 0 && green > yellow)) out.push('The green limit must be above the yellow limit.');
  if (!Number.isInteger(s.utilization.baseSamples) || s.utilization.baseSamples < 1) out.push('Samples per standard time must be a whole number, 1 or more.');
  const rows = s.utilization.standardTimes;
  if (!rows.length) out.push('Keep at least one test in the standard times.');
  const names = rows.map((r) => r.test.trim().toLowerCase());
  if (names.some((n) => !n)) out.push('Every test row needs a name.');
  if (new Set([...names, DEFAULT_ENTRY_NAME.toLowerCase()]).size !== names.length + 1) out.push('Two test rows have the same name.');
  if (rows.some((r) => !r.match.some((m) => m.trim()))) out.push('Every test row needs at least one match word.');
  const bad = (steps: TestSteps) => STEP_KEYS.some((k) => !Number.isFinite(steps[k]) || steps[k] < 0);
  if (bad(s.utilization.defaultSteps) || rows.some((r) => bad(r.steps))) out.push('Step minutes must be 0 or more.');
  if (s.people.mode === 'selected' && !s.people.contactIds.length) out.push('Select at least one person, or show everyone.');
  const values = s.otherWork.people.map((r) => norm(r.value));
  if (values.some((v) => !v)) out.push('Every manpower form row needs the value the form stores.');
  if (new Set(values.filter(Boolean)).size !== values.filter(Boolean).length) out.push('Two manpower form rows have the same value.');
  return out;
}
