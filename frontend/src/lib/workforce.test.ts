import { describe, expect, it } from 'vitest';
import { buildPeople } from './people';
import { classifyTest, shownStatuses } from './status';
import { toTest } from './tests';
import { coveredMs, utilization } from './utilization';
import { buildWorkforce, byUtilization, hasApprovals, hasTests, totals } from './workforce';
import type { Activity, PendingApproval, Test } from '@/types/workforce';

const H = 3_600_000;
const day = { start: Date.parse('2026-11-02T00:00:00+05:30'), end: Date.parse('2026-11-02T23:59:59.999+05:30') };
const now = Date.parse('2026-11-02T12:00:00+05:30');
const at = (hh: number) => day.start + hh * H;

describe('status rule (LG / Chamber Utilisation)', () => {
  it('trusts a stored Completed, otherwise lets the dates decide', () => {
    expect(classifyTest('Completed', at(13), at(20), now)).toBe('completed');
    expect(classifyTest('Not Started', at(1), at(5), now)).toBe('completed');
    expect(classifyTest('In Progress', at(1), at(5), now)).toBe('completed');
    expect(classifyTest('Not Started', at(9), at(15), now)).toBe('inProgress');
    expect(classifyTest('In Progress', at(14), at(16), now)).toBe('scheduled');
  });
  it('shows only configured statuses the rule supports, in lifecycle order', () => {
    expect(shownStatuses(undefined).map((s) => s.key)).toEqual(['scheduled', 'inProgress', 'completed']);
    expect(shownStatuses(['completed', 'cancelled', 'scheduled']).map((s) => s.key)).toEqual(['scheduled', 'completed']);
  });
});

describe('toTest', () => {
  const device = { devID: 'LGPLC_J1', name: 'Chamber 01' };
  it('skips rows without a start date and falls back to plannedDuration for a missing end', () => {
    expect(toTest({ _id: 'x', devID: 'LGPLC_J1', startDateTime: null }, device, now)).toBeNull();
    const t = toTest({ _id: 'y', devID: 'LGPLC_J1', startDateTime: new Date(at(10)).toISOString(), endDateTime: null, plannedDuration: '4' }, device, now)!;
    expect(t.end - t.start).toBe(4 * H);
    expect(t).toMatchObject({ testName: 'Untitled test', deviceName: 'Chamber 01', status: 'inProgress' });
  });
});

describe('coverage utilization', () => {
  it('counts overlapping tests once and clips to the range', () => {
    const spans = [
      { start: at(2), end: at(6) },
      { start: at(4), end: at(8) }, // overlaps the first
      { start: at(20), end: at(30) }, // runs past the end of the day
      { start: day.start - 10 * H, end: at(1) }, // started the day before
    ];
    expect(coveredMs(spans, day) / H).toBeCloseTo(1 + 6 + 4, 3);
    const u = utilization(spans, day);
    expect(u.totalHours).toBeCloseTo(24, 3);
    expect(u.percent).toBeCloseTo((11 / 24) * 100, 2);
  });
  it('never exceeds 100% and is 0 with no tests', () => {
    expect(utilization([{ start: day.start - H, end: day.end + H }, { start: at(3), end: at(9) }], day).percent).toBe(100);
    expect(utilization([], day)).toEqual({ assignedHours: 0, totalHours: expect.any(Number), percent: 0 });
  });
});

describe('buildWorkforce', () => {
  const people = buildPeople(
    [
      { id: 'asha', name: 'Asha Verma', emails: ['asha@lab.example'], department: 'QA Lab', jobTitle: '', created: 1 },
      { id: 'kiran', name: 'Kiran Das', emails: ['kiran@lab.example'], department: 'QA Lab', jobTitle: '', created: 2 },
      { id: 'hod', name: 'Head Person', emails: ['hod@lab.example'], department: 'HOD', jobTitle: '', created: 3 },
    ],
    { includeEmailDomains: ['lab.example'], excludeContactIds: [], aliases: {}, departments: {} },
  );
  const test = (id: string, inspector: string, s: number, e: number, status: Test['status']): Test => ({
    id, devID: 'LGPLC_J1', deviceName: 'Chamber 01', testName: id, testType: 'Reliability', productCategory: '',
    partName: '', partNumber: '', supplier: '', sampleQuantity: 2, start: s, end: e, status, inspector,
  });
  const tests = [
    test('t1', 'asha@lab.example', at(1), at(5), 'completed'),
    test('t2', 'Asha Verma', at(10), at(18), 'inProgress'),
    test('t3', 'Asha', at(15), at(17), 'scheduled'),
    test('t4', 'Unknown Person', at(2), at(3), 'completed'),
    test('t5', 'unknown person ', at(4), at(5), 'completed'),
    test('t6', '', at(4), at(5), 'completed'),
    test('old', 'Asha', day.start - 30 * H, day.start - 20 * H, 'completed'), // outside the range
  ];
  const base = { tests, people, range: day, asOf: now, aliases: {}, statuses: shownStatuses(undefined) };

  it('ties tests to people, newest first, with counts, active tests and coverage', () => {
    const view = buildWorkforce({ ...base, inspectorDepartments: [] });
    expect(view.people.map((p) => p.person.id)).toEqual(['asha']);
    const asha = view.people[0];
    expect(asha.tests.map((t) => t.id)).toEqual(['t3', 't2', 't1']);
    expect(asha.counts).toEqual({ scheduled: 1, inProgress: 1, completed: 1 });
    expect(asha.activeTests).toBe(1);
    expect(asha.assignedHours).toBeCloseTo(4 + 8, 3);
  });

  it('lists unmatched values with their test counts and never assigns them', () => {
    const view = buildWorkforce({ ...base, inspectorDepartments: [] });
    expect(view.unmatched).toEqual([
      { raw: 'Unknown Person', tests: 2, reason: 'no match', source: 'test logs' },
      { raw: '', tests: 1, reason: 'blank', source: 'test logs' },
    ]);
  });

  it('without showEveryone: people with work, plus idle members of the configured departments; average over people with tests', () => {
    const none = totals(buildWorkforce({ ...base, inspectorDepartments: [] }).people);
    expect(none).toMatchObject({ totalPeople: 1, activePeople: 1 });
    const view = buildWorkforce({ ...base, inspectorDepartments: ['qa lab'] });
    expect(view.people.map((p) => p.person.id)).toEqual(['asha', 'kiran']);
    const t = totals(view.people);
    expect(t).toMatchObject({ totalPeople: 2, activePeople: 1 });
    expect(t.averageUtilization).toBeCloseTo(view.people[0].utilization, 6);
    expect(view.departments).toEqual(['QA Lab']);
  });

  const act = (id: string, who: string, at: number, kind: Activity['kind'] = 'planApproval'): Activity => ({ id, kind, at, who, title: id });
  const wait = (id: string, who: string, item = id): PendingApproval => ({ id, item, kind: 'plan', title: id, stage: 'HOD', since: at(1), who });

  it('showEveryone lists every person grouped by department, people with work first inside each', () => {
    const view = buildWorkforce({ ...base, showEveryone: true, inspectorDepartments: [] });
    expect(view.people.map((p) => [p.person.department, p.person.id])).toEqual([
      ['HOD', 'hod'],
      ['QA Lab', 'asha'],
      ['QA Lab', 'kiran'],
    ]);
    expect(view.departments).toEqual(['HOD', 'QA Lab']);
    expect(totals(view.people)).toMatchObject({ totalPeople: 3, activePeople: 1 });
  });

  it('credits RTMS work in the range by email, and approvals waiting now regardless of the range', () => {
    const view = buildWorkforce({
      ...base,
      showEveryone: true,
      inspectorDepartments: [],
      activities: [
        act('a1', 'HOD@lab.example', at(9)),
        act('a2', 'hod@lab.example', at(11), 'resultUpload'),
        act('old', 'hod@lab.example', day.start - 5 * H), // before the range
      ],
      pending: [wait('p1', 'kiran@lab.example')],
    });
    const hod = view.people.find((p) => p.person.id === 'hod')!;
    expect(hod.activities.map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(hod.activityCounts).toEqual({ planApproval: 1, resultUpload: 1 });
    const kiran = view.people.find((p) => p.person.id === 'kiran')!;
    expect(kiran.waiting.map((w) => w.id)).toEqual(['p1']);
    expect(totals(view.people)).toMatchObject({ activePeople: 2, waitingApprovals: 1, waitingPeople: 1, oldestWaitingSince: at(1), peopleWithTests: 1 });
    // One plan waiting on two approvers is on both cards but counts once.
    const both = buildWorkforce({ ...base, showEveryone: true, inspectorDepartments: [], pending: [wait('p1a', 'kiran@lab.example', 'p1'), wait('p1b', 'hod@lab.example', 'p1')] });
    expect(both.people.filter((p) => p.waiting.length).map((p) => p.person.id)).toEqual(['hod', 'kiran']);
    expect(totals(both.people).waitingApprovals).toBe(1);
    // Without showEveryone, a person with only a waiting approval still appears.
    expect(buildWorkforce({ ...base, inspectorDepartments: [], pending: [wait('p1', 'kiran@lab.example')] }).people.map((p) => p.person.id)).toEqual(['asha', 'kiran']);
  });

  it('lists unknown lab RTMS emails as unmatched, but skips emails outside the lab domains', () => {
    const view = buildWorkforce({
      ...base,
      inspectorDepartments: [],
      labDomains: ['lab.example'],
      activities: [act('x1', 'gone@lab.example', at(9)), act('x2', 'gone@lab.example', at(10)), act('x3', 'staff@vendor.example', at(9))],
    });
    expect(view.unmatched).toContainEqual({ raw: 'gone@lab.example', tests: 2, reason: 'no match', source: 'RTMS' });
    expect(view.unmatched.some((u) => u.raw.includes('vendor'))).toBe(false);
  });

  it('lists by utilization, then people with work, then more work items, then name; tells assigned tests from approvals', () => {
    const view = buildWorkforce({
      ...base,
      showEveryone: true,
      inspectorDepartments: [],
      activities: [act('a1', 'hod@lab.example', at(9))],
      pending: [wait('p1', 'kiran@lab.example')],
    });
    // Asha has test time; the HOD and Kiran have none, and only the HOD has work in the range (Kiran's approval just waits).
    expect([...view.people].sort(byUtilization).map((p) => p.person.id)).toEqual(['asha', 'hod', 'kiran']);
    const by = Object.fromEntries(view.people.map((p) => [p.person.id, p]));
    expect([hasTests(by.asha), hasApprovals(by.asha)]).toEqual([true, false]);
    expect([hasTests(by.hod), hasApprovals(by.hod)]).toEqual([false, true]);
    expect([hasTests(by.kiran), hasApprovals(by.kiran)]).toEqual([false, true]);
  });
});
