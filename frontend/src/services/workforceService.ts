import { AuthRequiredError, getToken } from '@/auth/session';
import { buildPeople, contactStats } from '@/lib/people';
import { latestReportLinks, RTMS_TABLES, toRtmsWork, type RtmsRows, type RtmsTable } from '@/lib/rtms';
import { runtimeConfig } from '@/lib/runtimeConfig';
import { shownStatuses } from '@/lib/status';
import { toTests } from '@/lib/tests';
import { toUtilizationRule } from '@/lib/dashboardSettings';
import { TREND_LOOKBACK_DAYS } from '@/lib/utilization';
import { buildWorkforce } from '@/lib/workforce';
import type { Range, Test, WorkforceView } from '@/types/workforce';
import { fetchContacts } from './iosense/contacts';
import { fetchTableRows } from './iosense/tables';
import { fetchTestLogs } from './iosense/testLogs';
import { loadSettings, type SettingsRecord } from './iosense/userConfig';

/** Midnight, TREND_LOOKBACK_DAYS − 1 days before the day `end` falls on (local time). */
function trendStart(end: number): number {
  const d = new Date(end);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (TREND_LOOKBACK_DAYS - 1));
  return d.getTime();
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface RtmsLoad {
  rows: RtmsRows;
  failed: { devID: string; reason: unknown }[];
}

/**
 * The RTMS tables have no date filter, so each is read whole: once per session, again on Refresh.
 * Changing the date range reuses them. Not tied to one request's abort signal, so a quick range
 * change doesn't throw away a half-finished read.
 */
let rtmsCache: { token: string | null; load: Promise<RtmsLoad> } | null = null;

function loadRtms(refresh: boolean): Promise<RtmsLoad> {
  const token = getToken();
  if (!refresh && rtmsCache && rtmsCache.token === token) return rtmsCache.load;
  const tables = Object.entries(RTMS_TABLES) as [RtmsTable, string][];
  const load = Promise.allSettled(tables.map(([, devID]) => fetchTableRows(devID))).then((results) => {
    const out: RtmsLoad = { rows: {}, failed: [] };
    results.forEach((r, i) => {
      const [key, devID] = tables[i];
      if (r.status === 'fulfilled') out.rows[key] = r.value;
      else out.failed.push({ devID, reason: r.reason });
    });
    // A rejected session must be read again after signing in.
    if (out.failed.some((f) => f.reason instanceof AuthRequiredError) && rtmsCache?.load === load) rtmsCache = null;
    return out;
  });
  rtmsCache = { token, load };
  return load;
}

/**
 * Loads one range from IOsense: the contact list, every device's test logs and the RTMS tables, in
 * parallel. A device or table that fails becomes a notice and the rest still show; a rejected
 * session asks for sign-in; the contact list is required (without it nothing can be tied to a person).
 */
export async function loadWorkforce(range: Range, opts: { asOf: number; signal?: AbortSignal; refresh?: boolean }): Promise<WorkforceView> {
  const cfg = runtimeConfig();
  const rtms: Promise<RtmsLoad> = cfg.rtms.enabled ? loadRtms(!!opts.refresh) : Promise.resolve({ rows: {}, failed: [] });
  // The settings saved on the Settings page (IOsense UserConfig, a read). Never blocks the dashboard: without them dashboard-config.json applies.
  const settings = loadSettings().then(
    (record): { record: SettingsRecord | null; error?: string } => ({ record }),
    (e: unknown) => ({ record: null, error: message(e) }),
  );
  const [contactsResult, rtmsResult, settingsResult, ...deviceResults] = await Promise.allSettled([
    fetchContacts(opts.signal),
    rtms,
    settings,
    // From up to 14 days before the range's end, for the 7-working-day trend; the cards still use the range only.
    ...cfg.devices.map((d) => fetchTestLogs(d.devID, Math.min(range.start, trendStart(range.end)), range.end, opts.signal)),
  ]);
  const rtmsLoad = rtmsResult.status === 'fulfilled' ? (rtmsResult.value as RtmsLoad) : { rows: {}, failed: [] };

  const failures = [contactsResult, ...deviceResults]
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => r.reason)
    .concat(rtmsLoad.failed.map((f) => f.reason));
  const stop = failures.find((e) => e instanceof AuthRequiredError) ?? failures.find(isAbort);
  if (stop) throw stop;
  if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (contactsResult.status === 'rejected') throw new Error(`The IOsense contact list could not be loaded: ${message(contactsResult.reason)}`);
  if (deviceResults.length && deviceResults.every((r) => r.status === 'rejected')) {
    throw new Error(`No test logs could be loaded: ${message((deviceResults[0] as PromiseRejectedResult).reason)}`);
  }

  const notices: string[] = [];
  const tests: Test[] = [];
  let skipped = 0;
  deviceResults.forEach((r, i) => {
    const device = cfg.devices[i];
    if (r.status === 'rejected') {
      notices.push(`${device.name} could not be loaded, so its tests are missing: ${message(r.reason)}`);
      return;
    }
    const converted = toTests(r.value as Awaited<ReturnType<typeof fetchTestLogs>>, device, opts.asOf);
    tests.push(...converted.tests);
    skipped += converted.skipped;
  });
  if (skipped) notices.push(`${skipped} test log${skipped === 1 ? ' has' : 's have'} no start date and ${skipped === 1 ? 'is' : 'are'} not shown.`);
  for (const f of rtmsLoad.failed) notices.push(`RTMS table ${f.devID} could not be loaded, so its approvals and uploads are missing: ${message(f.reason)}`);
  const reports = latestReportLinks(rtmsLoad.rows.resultPlan);
  for (const t of tests) if (t.status === 'completed' && t.planId) t.reportUrl = reports.get(t.planId);
  const work = toRtmsWork(rtmsLoad.rows);
  if (work.skipped) notices.push(`${work.skipped} RTMS row${work.skipped === 1 ? ' has' : 's have'} no date and ${work.skipped === 1 ? 'is' : 'are'} not shown.`);

  const contacts = contactsResult.value as Awaited<ReturnType<typeof fetchContacts>>;
  const people = buildPeople(contacts, cfg.people);
  const read = settingsResult.status === 'fulfilled' ? (settingsResult.value as Awaited<typeof settings>) : { record: null, error: message(settingsResult.reason) };
  const saved = read.record?.settings;
  const userConfig = read.error
    ? { state: 'failed' as const, message: `Not connected to IOsense user config: ${read.error} Using dashboard-config.json.` }
    : saved
      ? { state: 'loaded' as const, message: 'Connected to IOsense user config: saved settings applied.', updatedAt: read.record?.updatedAt ?? null }
      : { state: 'none' as const, message: 'Connected to IOsense user config: no settings saved yet, using dashboard-config.json.' };
  return buildWorkforce({
    tests,
    activities: work.activities,
    pending: work.pending,
    people,
    contactStats: contactStats(contacts, cfg.people, people),
    range,
    asOf: opts.asOf,
    aliases: cfg.people.aliases,
    showEveryone: cfg.people.showEveryone,
    inspectorDepartments: cfg.people.inspectorDepartments,
    labDomains: cfg.people.includeEmailDomains,
    excludedDomains: cfg.people.excludeEmailDomains,
    statuses: shownStatuses(cfg.statuses),
    utilization: saved ? toUtilizationRule(saved) : cfg.utilization,
    bands: saved?.utilization.bands,
    onlyContactIds: saved?.people.mode === 'selected' ? saved.people.contactIds : undefined,
    userConfig,
    notices,
  });
}
