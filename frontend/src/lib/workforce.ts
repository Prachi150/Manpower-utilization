import type {
  Activity,
  ActivityKind,
  OtherTask,
  PendingApproval,
  Person,
  PersonSummary,
  Range,
  StatusDef,
  StatusKey,
  Test,
  UnmatchedName,
  UserConfigStatus,
  WorkforceView,
} from '@/types/workforce';
import { formLabel, formValueShown, otherHoursIn } from './otherWork';
import { makeMatcher, NOT_SET, type ContactStats } from './people';
import { norm } from './text';
import { BAND_LIMITS, LOGIC_SHEET_RULE, lastWorkingDays, standardTimeFor, utilization, type BandLimits, type UtilizationRule } from './utilization';

export interface WorkforceInput {
  tests: readonly Test[];
  /** RTMS work (approvals, uploads, plans), any date; only the range is credited. */
  activities?: readonly Activity[];
  /** Approvals waiting now. */
  pending?: readonly PendingApproval[];
  /** Work logged in the manpower form, any date; only the range is credited. */
  otherTasks?: readonly OtherTask[];
  /** How the form's dropdown values are tied to people: their labels (auto-match), and overrides to a contact ID. */
  otherWork?: { labels: Record<string, string>; people: Record<string, string> };
  people: readonly Person[];
  range: Range;
  asOf: number;
  aliases: Record<string, string>;
  /** Show every person (the lab's whole contact list), not only those with work. */
  showEveryone?: boolean;
  /** Departments whose members are shown even with no work in the range (when not showing everyone). */
  inspectorDepartments: readonly string[];
  /** RTMS emails outside these domains belong to people who are not on the dashboard by design. Empty = no allow-list. */
  labDomains?: readonly string[];
  /** RTMS emails in these domains are skipped too (e.g. Faclon staff). */
  excludedDomains?: readonly string[];
  /** How the contact list became the people shown, for the Total Manpower card. */
  contactStats?: ContactStats;
  statuses: StatusDef[];
  /** Standard time and productive hours (Logic sheet); defaults to LOGIC_SHEET_RULE. */
  utilization?: UtilizationRule;
  /** Colour limits; defaults to BAND_LIMITS. */
  bands?: BandLimits;
  /** Settings "only the people I pick": only these primary contact IDs are shown. */
  onlyContactIds?: readonly string[];
  /** The read of the settings in UserConfig. */
  userConfig?: UserConfigStatus;
  notices?: string[];
}

const overlaps = (t: Test, r: Range) => t.start <= r.end && t.end >= r.start;
const inRange = (a: Activity, r: Range) => a.at >= r.start && a.at <= r.end;

/** Departments in the filter and on screen: A–Z, "Not set" last. */
export const byDepartment = (a: string, b: string) => (a === NOT_SET ? 1 : b === NOT_SET ? -1 : a.localeCompare(b));

function summarise(
  person: Person,
  tests: Test[],
  otherTasks: OtherTask[],
  activities: Activity[],
  waiting: PendingApproval[],
  range: Range,
  rule: UtilizationRule,
  trend: PersonSummary['trend'],
): PersonSummary {
  const sorted = tests.map((t) => ({ ...t, standard: standardTimeFor(t, rule) })).sort((a, b) => b.start - a.start || a.testName.localeCompare(b.testName));
  const counts: Partial<Record<StatusKey, number>> = {};
  for (const t of sorted) counts[t.status] = (counts[t.status] ?? 0) + 1;
  const activityCounts: Partial<Record<ActivityKind, number>> = {};
  for (const a of activities) activityCounts[a.kind] = (activityCounts[a.kind] ?? 0) + 1;
  const u = utilization(sorted, range, rule, otherHoursIn(otherTasks, range));
  return {
    person,
    tests: sorted,
    otherTasks: [...otherTasks].sort((a, b) => b.at - a.at || a.title.localeCompare(b.title)),
    counts,
    activeTests: counts.inProgress ?? 0,
    testsCounted: u.testsCounted,
    testsMatched: u.testsMatched,
    assignedHours: u.assignedHours,
    testHours: u.testHours,
    otherHours: u.otherHours,
    totalHours: u.totalHours,
    workingDays: u.workingDays,
    utilization: u.percent,
    activities: [...activities].sort((a, b) => b.at - a.at || a.title.localeCompare(b.title)),
    activityCounts,
    waiting: [...waiting].sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity) || a.title.localeCompare(b.title)),
    trend,
  };
}

/** Has tests, other tasks or RTMS work in the range. */
export const hasWork = (s: PersonSummary) => s.tests.length > 0 || s.otherTasks.length > 0 || s.activities.length > 0;

/** Kinds of work the page can be narrowed to (the "Show" filter). */
export type WorkKind = 'tests' | 'other' | 'approvals';

/** Inspects at least one test overlapping the range. */
export const hasTests = (s: PersonSummary) => s.tests.length > 0;

/** Logged other work in the manpower form in the range. */
export const hasOtherTasks = (s: PersonSummary) => s.otherTasks.length > 0;

/** Has work time in the range (tests or other tasks): the people utilization is averaged over. */
export const hasWorkTime = (s: PersonSummary) => hasTests(s) || hasOtherTasks(s);

/** Has approvals: waiting on them now, or given in the range. */
export const hasApprovals = (s: PersonSummary) =>
  s.waiting.length > 0 || s.activities.some((a) => a.kind === 'planApproval' || a.kind === 'resultApproval');

export const WORK_FILTERS: Record<WorkKind, (s: PersonSummary) => boolean> = { tests: hasTests, other: hasOtherTasks, approvals: hasApprovals };

/** The order people are listed in: highest utilization first; at equal utilization, people with work, then more work items, then by name. */
export const byUtilization = (a: PersonSummary, b: PersonSummary) =>
  b.utilization - a.utilization ||
  Number(hasWork(b)) - Number(hasWork(a)) ||
  b.activities.length + b.waiting.length - (a.activities.length + a.waiting.length) ||
  a.person.name.localeCompare(b.person.name);

/** Tests + RTMS work + people → the dashboard's cards, unmatched names and filter options. */
export function buildWorkforce(input: WorkforceInput): WorkforceView {
  const match = makeMatcher(input.people, input.aliases);
  const tests = new Map<string, Test[]>();
  const other = new Map<string, OtherTask[]>();
  const acts = new Map<string, Activity[]>();
  const waits = new Map<string, PendingApproval[]>();
  const unmatched = new Map<string, UnmatchedName>();
  const miss = (raw: string, reason: UnmatchedName['reason'], source: UnmatchedName['source']) => {
    const key = `${source}|${norm(raw)}`;
    const entry = unmatched.get(key) ?? { raw, tests: 0, reason, source };
    entry.tests++;
    unmatched.set(key, entry);
  };
  const domains = (input.labDomains ?? []).map((d) => norm(d).replace(/^@/, '')).filter(Boolean);
  const excluded = (input.excludedDomains ?? []).map((d) => norm(d).replace(/^@/, '')).filter(Boolean);
  const outsideLab = (who: string) =>
    who.includes('@') && (excluded.some((d) => norm(who).endsWith('@' + d)) || (domains.length > 0 && !domains.some((d) => norm(who).endsWith('@' + d))));
  const credit = <T extends { who: string }>(items: readonly T[], into: Map<string, T[]>) => {
    for (const item of items) {
      if (outsideLab(item.who)) continue;
      const m = match(item.who);
      if ('person' in m) into.set(m.person.id, [...(into.get(m.person.id) ?? []), item]);
      else miss(item.who, m.reason, 'RTMS');
    }
  };

  // Tests overlapping the range go on the cards; the rest (loaded for the trend) only feed the trend.
  const trendTests = new Map<string, Test[]>();
  for (const t of input.tests) {
    const inRange = overlaps(t, input.range);
    const m = match(t.inspector);
    if ('person' in m) {
      trendTests.set(m.person.id, [...(trendTests.get(m.person.id) ?? []), t]);
      if (inRange) tests.set(m.person.id, [...(tests.get(m.person.id) ?? []), t]);
    } else if (inRange) miss(t.inspector, m.reason, 'test logs');
  }
  const rule = input.utilization ?? LOGIC_SHEET_RULE;
  const trendDays = lastWorkingDays(input.range.end, rule.workingDays);
  credit((input.activities ?? []).filter((a) => inRange(a, input.range)), acts);
  credit(input.pending ?? [], waits);

  // The manpower form names people by its dropdown value ("yadwinderSingh"): an override in otherWork.people
  // (as an alias) wins, else the value's label ("Yadwinder Singh") is matched like an inspector name.
  // Tasks of any date feed the trend; only those in the range go on the cards.
  const labels = input.otherWork?.labels ?? {};
  const matchForm = makeMatcher(input.people, input.otherWork?.people ?? {});
  const trendOther = new Map<string, OtherTask[]>();
  for (const t of input.otherTasks ?? []) {
    const inRange = t.at >= input.range.start && t.at <= input.range.end;
    let m = matchForm(t.who);
    if (!('person' in m) && m.reason !== 'alias target unknown') m = matchForm(formLabel(t.who, labels));
    if ('person' in m) {
      trendOther.set(m.person.id, [...(trendOther.get(m.person.id) ?? []), t]);
      if (inRange) other.set(m.person.id, [...(other.get(m.person.id) ?? []), t]);
    } else if (inRange) miss(formValueShown(t.who, labels), m.reason, 'work form');
  }

  const wanted = new Set(input.inspectorDepartments.map(norm).filter(Boolean));
  const only = input.onlyContactIds ? new Set(input.onlyContactIds) : null;
  const shown = input.people.filter(
    (p) =>
      (only ? only.has(p.id) : true) &&
      (input.showEveryone || tests.has(p.id) || other.has(p.id) || acts.has(p.id) || waits.has(p.id) || wanted.has(norm(p.department))),
  );
  // Department groups; inside each, people with work first, busiest first.
  const people = shown
    .map((p) =>
      summarise(
        p,
        tests.get(p.id) ?? [],
        other.get(p.id) ?? [],
        acts.get(p.id) ?? [],
        waits.get(p.id) ?? [],
        input.range,
        rule,
        trendDays.map((day) => ({ day: day.start, percent: utilization(trendTests.get(p.id) ?? [], day, rule, otherHoursIn(trendOther.get(p.id) ?? [], day)).percent })),
      ),
    )
    .sort(
      (a, b) =>
        byDepartment(a.person.department, b.person.department) ||
        Number(hasWork(b)) - Number(hasWork(a)) ||
        b.utilization - a.utilization ||
        b.activities.length + b.waiting.length - (a.activities.length + a.waiting.length) ||
        a.person.name.localeCompare(b.person.name),
    );

  return {
    range: input.range,
    asOf: input.asOf,
    people,
    unmatched: [...unmatched.values()].sort((a, b) => b.tests - a.tests || a.raw.localeCompare(b.raw)),
    notices: input.notices ?? [],
    departments: [...new Set(people.map((p) => p.person.department))].sort(byDepartment),
    statuses: input.statuses,
    utilizationRule: input.utilization ?? LOGIC_SHEET_RULE,
    bands: input.bands ?? BAND_LIMITS,
    userConfig: input.userConfig ?? { state: 'none', message: 'Settings from dashboard-config.json.' },
    contactStats: input.contactStats,
    pickedPeople: only ? input.people.filter((p) => only.has(p.id)).length : undefined,
  };
}

/** Summary figures for the people currently on screen (after filters). */
export function totals(people: readonly PersonSummary[]) {
  const withTests = people.filter(hasWorkTime);
  return {
    totalPeople: people.length,
    activePeople: people.filter(hasWork).length,
    /** Mean utilization (work time ÷ productive time) over people with tests or other tasks in the range. */
    averageUtilization: withTests.length ? withTests.reduce((s, p) => s + p.utilization, 0) / withTests.length : 0,
    /** Plans and reports waiting now; one with two approvers at its stage counts once. */
    waitingApprovals: new Set(people.flatMap((p) => p.waiting.map((w) => w.item))).size,
    /** People holding at least one waiting approval. */
    waitingPeople: people.filter((p) => p.waiting.length > 0).length,
    /** When the longest-waiting approval reached its stage (epoch ms), if known. */
    oldestWaitingSince: people.flatMap((p) => p.waiting.map((w) => w.since)).reduce<number | null>((m, t) => (t != null && (m == null || t < m) ? t : m), null),
    peopleWithTests: withTests.length,
  };
}
