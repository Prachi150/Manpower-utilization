import type { Person, PersonSummary, Range, StatusDef, StatusKey, Test, UnmatchedName, UnmatchedReason, WorkforceView } from '@/types/workforce';
import { makeMatcher, NOT_SET } from './people';
import { norm } from './text';
import { utilization } from './utilization';

export interface WorkforceInput {
  tests: readonly Test[];
  people: readonly Person[];
  range: Range;
  asOf: number;
  aliases: Record<string, string>;
  /** Departments whose members count as inspectors even with no tests in the range. */
  inspectorDepartments: readonly string[];
  statuses: StatusDef[];
  notices?: string[];
}

const overlaps = (t: Test, r: Range) => t.start <= r.end && t.end >= r.start;

function summarise(person: Person, tests: Test[], range: Range): PersonSummary {
  const sorted = [...tests].sort((a, b) => b.start - a.start || a.testName.localeCompare(b.testName));
  const counts: Partial<Record<StatusKey, number>> = {};
  for (const t of sorted) counts[t.status] = (counts[t.status] ?? 0) + 1;
  const u = utilization(sorted, range);
  return {
    person,
    tests: sorted,
    counts,
    activeTests: counts.inProgress ?? 0,
    assignedHours: u.assignedHours,
    totalHours: u.totalHours,
    utilization: u.percent,
  };
}

/** Tests + people → the dashboard's cards, unmatched names and filter options. */
export function buildWorkforce(input: WorkforceInput): WorkforceView {
  const match = makeMatcher(input.people, input.aliases);
  const byPerson = new Map<string, Test[]>();
  const unmatched = new Map<string, { raw: string; tests: number; reason: UnmatchedReason }>();

  for (const t of input.tests) {
    if (!overlaps(t, input.range)) continue;
    const m = match(t.inspector);
    if ('person' in m) byPerson.set(m.person.id, [...(byPerson.get(m.person.id) ?? []), t]);
    else {
      const key = norm(t.inspector);
      const entry = unmatched.get(key) ?? { raw: t.inspector, tests: 0, reason: m.reason };
      entry.tests++;
      unmatched.set(key, entry);
    }
  }

  const wanted = new Set(input.inspectorDepartments.map(norm).filter(Boolean));
  const active = input.people.filter((p) => byPerson.has(p.id)).map((p) => summarise(p, byPerson.get(p.id)!, input.range));
  const idle = input.people
    .filter((p) => !byPerson.has(p.id) && wanted.has(norm(p.department)))
    .map((p) => summarise(p, [], input.range));
  const byLoad = (a: PersonSummary, b: PersonSummary) => b.utilization - a.utilization || a.person.name.localeCompare(b.person.name);
  const people = [...active.sort(byLoad), ...idle.sort(byLoad)];

  const departments = [...new Set(people.map((p) => p.person.department))].sort((a, b) =>
    a === NOT_SET ? 1 : b === NOT_SET ? -1 : a.localeCompare(b),
  );

  return {
    range: input.range,
    asOf: input.asOf,
    people,
    unmatched: [...unmatched.values()].sort((a, b) => b.tests - a.tests || a.raw.localeCompare(b.raw)) satisfies UnmatchedName[],
    notices: input.notices ?? [],
    departments,
    statuses: input.statuses,
  };
}

/** Summary figures for the people currently on screen (after filters). */
export function totals(people: readonly PersonSummary[]) {
  const active = people.filter((p) => p.tests.length > 0);
  return {
    totalInspectors: people.length,
    activeInspectors: active.length,
    averageUtilization: active.length ? active.reduce((s, p) => s + p.utilization, 0) / active.length : 0,
  };
}
