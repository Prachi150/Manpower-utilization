import { describe, expect, it } from 'vitest';
import { buildPeople } from './people';
import { classifyTest, shownStatuses } from './status';
import { toTest } from './tests';
import { coveredMs, utilization } from './utilization';
import { buildWorkforce, totals } from './workforce';
import type { Test } from '@/types/workforce';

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
      { raw: 'Unknown Person', tests: 2, reason: 'no match' },
      { raw: '', tests: 1, reason: 'blank' },
    ]);
  });

  it('Total = active + idle members of the configured inspector departments; average over active only', () => {
    const none = totals(buildWorkforce({ ...base, inspectorDepartments: [] }).people);
    expect(none).toMatchObject({ totalInspectors: 1, activeInspectors: 1 });
    const view = buildWorkforce({ ...base, inspectorDepartments: ['qa lab'] });
    expect(view.people.map((p) => p.person.id)).toEqual(['asha', 'kiran']);
    const t = totals(view.people);
    expect(t).toMatchObject({ totalInspectors: 2, activeInspectors: 1 });
    expect(t.averageUtilization).toBeCloseTo(view.people[0].utilization, 6);
    expect(view.departments).toEqual(['QA Lab']);
  });
});
