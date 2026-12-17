import type { Device } from '@/types/workforce';
import { DEFAULT_OTHER_WORK, type OtherWorkConfig } from './otherWork';
import type { PeopleConfig } from './people';
import { LOGIC_SHEET_RULE, STEP_KEYS, type StandardTime, type TestSteps, type UtilizationRule } from './utilization';

/**
 * Per-site settings, read from /dashboard-config.json next to index.html (format: iosense.md §6).
 * The same static build serves every site; editing the file needs no rebuild.
 * JSON rather than a script, so the file can never run code. Never put a token or password in it.
 */
export interface RuntimeConfig {
  /** IOsense API, e.g. http://10.102.120.46:3002 */
  iosenseApiUrl: string;
  /** IOsense web origin, sent as the `organisation` header, e.g. http://10.102.120.46 */
  iosenseOrganisation: string;
  /** A device's IOsense page; {devID} is replaced. Empty = no links. */
  chamberPageUrl: string;
  /** A test plan's RTMS page, for plans waiting on approval; {planId} is replaced. Empty = no links. */
  planPageUrl: string;
  devices: Device[];
  people: PeopleConfig & { excludeEmailDomains: string[]; inspectorDepartments: string[]; showEveryone: boolean };
  /** Credit RTMS work (approvals, result uploads, plans) and show approvals waiting on people. */
  rtms: { enabled: boolean };
  /** The manpower form's table: work done outside the assigned tests, credited as hours (lib/otherWork.ts). */
  otherWork: OtherWorkConfig;
  /** Statuses to show (keys from lib/status.ts). */
  statuses: string[];
  /** Logic sheet of "Manpower Utilization Calculation.xlsx": standard minutes per test, shift, breaks, working days. */
  utilization: UtilizationRule;
  taskBoard: { pageSize: number };
}

/**
 * Defaults = the shipped public/dashboard-config.json. Device names follow LG's Overview and the
 * Chamber Utilisation dashboard ("Chamber 01"); IOsense's own device names drop the zero.
 */
export const DEFAULT_CONFIG: RuntimeConfig = {
  iosenseApiUrl: 'http://10.102.120.46:3002',
  iosenseOrganisation: 'http://10.102.120.46',
  chamberPageUrl: 'http://10.102.120.46/devices/lg_env_chmbr_tst?devID={devID}',
  planPageUrl: '',
  devices: [
    { devID: 'LGPLC_J1', name: 'Chamber 01' },
    { devID: 'LGPLC_K1', name: 'Chamber 04' },
    { devID: 'LGPLC_H1', name: 'Chamber 05' },
    { devID: 'LGPLC_E1', name: 'Chamber 07' },
    { devID: 'LGPLC_N1', name: 'Chamber 08' },
    { devID: 'LGPLC_M1', name: 'Chamber 09' },
    { devID: 'LGPLC_L1', name: 'Chamber 11' },
    { devID: 'LGPLC_A1', name: 'Chamber 12' },
    { devID: 'LGPLC_G1', name: 'Chamber B' },
    { devID: 'LGPLC_D1', name: 'Chamber C' },
    { devID: 'LGPLC_B1', name: 'Chamber D' },
    { devID: 'LGPLC_C1', name: 'Chamber F' },
    { devID: 'Non_Chamber_Tests', name: 'Bench tests' },
  ],
  people: {
    includeEmailDomains: [],
    excludeEmailDomains: ['faclon.com', 'iosense.io'],
    excludeContactIds: [],
    aliases: {},
    departments: {},
    inspectorDepartments: [],
    showEveryone: true,
  },
  rtms: { enabled: true },
  otherWork: DEFAULT_OTHER_WORK,
  statuses: ['scheduled', 'inProgress', 'completed'],
  utilization: LOGIC_SHEET_RULE,
  taskBoard: { pageSize: 10 },
};

const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
const list = (v: unknown, fallback: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : fallback);
const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const record = (v: unknown): Record<string, string> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'))
    : {};

const minutes = (v: unknown, fallback: number, min: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= 1440 ? v : fallback);

/**
 * Time Calculation rows from the config, one per test, with the sheet's columns as minutes for 5 samples:
 * { "test", "match": [...], "preparation", "setupLoading", "monitoring", "unloading", "measurement", "analysis", "report", "upload" }.
 * A row missing its name, a match word or any step is skipped; a missing or empty list keeps the sheet's.
 */
export function parseStandardTimes(v: unknown, fallback: StandardTime[]): StandardTime[] {
  if (!Array.isArray(v)) return fallback;
  const rows = v.flatMap((r): StandardTime[] => {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const test = typeof o.test === 'string' ? o.test.trim() : '';
    const match = list(o.match, []).map((m) => m.trim()).filter(Boolean);
    const steps = Object.fromEntries(STEP_KEYS.map((k) => [k, minutes(o[k], -1, 0)])) as unknown as TestSteps;
    return test && match.length && STEP_KEYS.every((k) => steps[k] >= 0) ? [{ test, match, steps }] : [];
  });
  return rows.length ? rows : fallback;
}

/** The "utilization" block; a missing or invalid value keeps the workbook's. An old { "mode": "coverage" } is ignored. */
function parseRule(v: unknown): UtilizationRule {
  const u = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const d = LOGIC_SHEET_RULE;
  const shiftMinutes = minutes(u.shiftMinutes, d.shiftMinutes, 1);
  const breakMinutes = minutes(u.breakMinutes, d.breakMinutes, 0);
  const days = Array.isArray(u.workingDays) ? [...new Set(u.workingDays.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))] : [];
  return {
    baseSamples: Number.isInteger(u.baseSamples) && (u.baseSamples as number) >= 1 && (u.baseSamples as number) <= 1000 ? (u.baseSamples as number) : d.baseSamples,
    defaultTest: typeof u.defaultTest === 'string' && u.defaultTest.trim() ? u.defaultTest.trim() : d.defaultTest,
    shiftMinutes,
    breakMinutes: breakMinutes < shiftMinutes ? breakMinutes : d.breakMinutes < shiftMinutes ? d.breakMinutes : 0,
    workingDays: days.length ? days.sort((a, b) => a - b) : d.workingDays,
    standardTimes: parseStandardTimes(u.standardTimes, d.standardTimes),
  };
}

/** The "otherWork" block: a missing key keeps the default, so an older config file still reads the form. */
function parseOtherWork(v: unknown): OtherWorkConfig {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_OTHER_WORK;
  return {
    enabled: flag(o.enabled, d.enabled),
    devID: text(o.devID, d.devID),
    labels: o.labels === undefined ? { ...d.labels } : record(o.labels),
    people: record(o.people),
    ignoreRowIds: o.ignoreRowIds === undefined ? [...d.ignoreRowIds] : list(o.ignoreRowIds, []).map((x) => x.trim()).filter(Boolean),
  };
}

/** Validates a parsed dashboard-config.json; anything missing or malformed falls back to the default. */
export function parseConfig(json: unknown): RuntimeConfig {
  const j = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const p = (j.people && typeof j.people === 'object' ? j.people : {}) as Record<string, unknown>;
  const d = DEFAULT_CONFIG;
  const devices = Array.isArray(j.devices)
    ? j.devices
        .filter((x): x is { devID: string; name?: unknown } => !!x && typeof x === 'object' && typeof (x as { devID?: unknown }).devID === 'string')
        .map((x) => ({ devID: x.devID.trim(), name: text(x.name, x.devID.trim()) }))
    : d.devices;
  const pageSize = Number((j.taskBoard as { pageSize?: unknown } | undefined)?.pageSize);
  return {
    iosenseApiUrl: text(j.iosenseApiUrl, d.iosenseApiUrl).replace(/\/+$/, ''),
    iosenseOrganisation: text(j.iosenseOrganisation, d.iosenseOrganisation),
    chamberPageUrl: typeof j.chamberPageUrl === 'string' ? j.chamberPageUrl.trim() : d.chamberPageUrl,
    planPageUrl: typeof j.planPageUrl === 'string' ? j.planPageUrl.trim() : d.planPageUrl,
    devices: devices.length ? devices : d.devices,
    people: {
      includeEmailDomains: list(p.includeEmailDomains, d.people.includeEmailDomains),
      excludeEmailDomains: list(p.excludeEmailDomains, d.people.excludeEmailDomains),
      excludeContactIds: list(p.excludeContactIds, []),
      aliases: record(p.aliases),
      departments: record(p.departments),
      inspectorDepartments: list(p.inspectorDepartments, []),
      showEveryone: flag(p.showEveryone, d.people.showEveryone),
    },
    rtms: { enabled: flag((j.rtms as { enabled?: unknown } | undefined)?.enabled, d.rtms.enabled) },
    otherWork: parseOtherWork(j.otherWork),
    statuses: list(j.statuses, d.statuses),
    utilization: parseRule(j.utilization),
    taskBoard: { pageSize: Number.isInteger(pageSize) && pageSize > 0 ? pageSize : d.taskBoard.pageSize },
  };
}

let current: RuntimeConfig = DEFAULT_CONFIG;
let loading: Promise<RuntimeConfig> | null = null;

/** Loads the site's settings once. A missing or broken file falls back to the defaults. */
export function loadRuntimeConfig(): Promise<RuntimeConfig> {
  loading ??= fetch('/dashboard-config.json', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : {}))
    .catch(() => ({}))
    .then((json: unknown) => (current = parseConfig(json)));
  return loading;
}

/** Settings loaded so far (the defaults until loadRuntimeConfig resolves). */
export const runtimeConfig = (): RuntimeConfig => current;

/** Fills a page address template, or null when none is configured. Only http(s) addresses are used. */
function pageUrl(template: string, key: string, value: string): string | null {
  if (!/^https?:\/\//i.test(template)) return null;
  return template.split(`{${key}}`).join(encodeURIComponent(value));
}

/** A device's IOsense page, or null when no address is configured. */
export const devicePageUrl = (devID: string) => pageUrl(current.chamberPageUrl, 'devID', devID);

/** A test plan's RTMS page, or null when no address is configured. */
export const planPageUrl = (planId: string) => pageUrl(current.planPageUrl, 'planId', planId);
