import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPeople } from './people';
import { classifyTest, shownStatuses } from './status';
import { toTest } from './tests';
import { parseConfig } from './runtimeConfig';
import { LOGIC_SHEET_RULE, lastWorkingDays, minutesInRange, rowMinutes, standardTimeFor, utilization, utilizationBand, workingDaysIn } from './utilization';
import { shiftHours } from './format';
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

describe('utilization (Manpower Utilization Calculation.xlsx: Logic and Time Calculation sheets)', () => {
  it('works the Logic sheet example with the Time Calculation times: 4 UV tests × 102 min ÷ (480 − 75) min', () => {
    const u = utilization([at(1), at(3), at(5), at(7)].map((start) => ({ start, end: start + H, testName: 'Ultraviolet Rays Test', sampleQuantity: 5 })), day);
    expect(u).toMatchObject({ testsCounted: 4, testsMatched: 4, workingDays: 1 });
    expect(u.assignedHours * 60).toBeCloseTo(408, 6);
    expect(u.totalHours * 60).toBeCloseTo(405, 6);
    expect(u.percent).toBeCloseTo((408 / 405) * 100, 6);
  });
  it('splits a test over its life: prep and setup on the start day, monitoring every working day it runs, the rest on the end day', () => {
    // THB Test: prep 10 + setup 10 | monitoring 30 | unloading 10 + measurement 12 + analysis 20 + report 15 + upload 5 = 62.
    const thb = (start: number, end: number, sampleQuantity?: number) => minutesInRange({ start, end, testName: 'THB Test', sampleQuantity }, day).minutes;
    expect(thb(at(9), at(12))).toBe(112); // starts and ends today: the whole standard time
    expect(thb(at(9), day.end + 48 * H)).toBe(20 + 30); // started today, still running
    expect(thb(day.start - 48 * H, day.end + 48 * H)).toBe(30); // running all day: monitoring only (e.g. a 45-day test)
    expect(thb(day.start - 48 * H, at(15))).toBe(30 + 62); // ends today
    expect(thb(day.start - 48 * H, day.start - 24 * H)).toBe(0); // over before today
    // 10 samples: start and end steps double, monitoring stays 30.
    expect(thb(at(9), day.end + 48 * H, 10)).toBe(40 + 30);
    expect(thb(day.start - 48 * H, day.end + 48 * H, 10)).toBe(30);
    // Over a week a running test is monitored on each working day (Mon–Sat), not on Sunday.
    const week = { start: Date.parse('2026-11-01T00:00:00+05:30'), end: Date.parse('2026-11-07T23:59:59.999+05:30') };
    expect(minutesInRange({ start: week.start - 48 * H, end: week.end + 48 * H, testName: 'THB Test' }, week).minutes).toBe(6 * 30);
    const u = utilization([{ start: day.start - 48 * H, end: day.end + 48 * H, testName: 'THB Test' }, { start: day.start - 48 * H, end: day.start - 24 * H, testName: 'THB Test' }], day);
    expect(u).toMatchObject({ testsCounted: 1 });
    expect(u.percent).toBeCloseTo((30 / 405) * 100, 6);
  });
  it('is not capped at 100% and is 0 with no tests', () => {
    expect(utilization(Array.from({ length: 6 }, () => ({ start: at(9), end: at(10), testName: 'Spike test' })), day).percent).toBeCloseTo((6 * 99 * 100) / 405, 6);
    expect(utilization([], day)).toMatchObject({ testsCounted: 0, assignedHours: 0, percent: 0 });
  });
  it('counts working days (Mon–Sat by default) in the local calendar', () => {
    // Sun 1 Nov – Sat 7 Nov 2026: six working days.
    const week = { start: Date.parse('2026-11-01T00:00:00+05:30'), end: Date.parse('2026-11-07T23:59:59.999+05:30') };
    expect(workingDaysIn(week, LOGIC_SHEET_RULE.workingDays)).toBe(6);
    expect(workingDaysIn(week, [1, 2, 3, 4, 5])).toBe(5);
    expect(utilization([], week).totalHours).toBeCloseTo((6 * 405) / 60, 6);
    // A Sunday-only range still has one day of productive time, so a Sunday test does not divide by zero.
    const sunday = { start: week.start, end: Date.parse('2026-11-01T23:59:59.999+05:30') };
    expect(utilization([{ start: sunday.start + H, end: sunday.start + 2 * H, testName: 'Drop test' }], sunday)).toMatchObject({ workingDays: 1, testsCounted: 1 });
  });
  it("sums the sheet's eight steps for 5 samples (not its Total column, which also adds the unit-time and multiplier columns)", () => {
    const total = (t: string) => standardTimeFor({ testName: t }, LOGIC_SHEET_RULE).minutes;
    // Sheet Total − Unit Time − Multiplier: UV 124 − 2 − 20, THB 134 − 2 − 20, Zero Hour 114.4 − 1.4 − 14, Screw Abrasion 104.8 − 0.8 − 8.
    expect([total('UV Test'), total('THB Test'), total('Zero Hour Test'), total('Screw Abrasion Test')]).toEqual([102, 112, 99, 96]);
    expect(LOGIC_SHEET_RULE.standardTimes).toHaveLength(24);
    expect(LOGIC_SHEET_RULE.standardTimes.every((r) => r.steps.monitoring === 30)).toBe(true);
  });
  it('up to 5 samples takes the sheet time; above 5 every step but monitoring (30 min) grows per sample', () => {
    const uv = (sampleQuantity: number | null) => standardTimeFor({ testName: 'UV Test', sampleQuantity }, LOGIC_SHEET_RULE);
    for (const n of [null, 0, 1, 3, 5]) expect(uv(n)).toEqual({ minutes: 102, test: 'UV Test', matched: true, samples: 5 });
    // 72 min of the other steps for 5 samples → 14.4 min a sample; 10 samples = the sheet's Multiplier column (prep 20).
    expect(uv(6).minutes).toBeCloseTo(30 + 72 * 6 / 5, 6);
    expect(uv(10)).toEqual({ minutes: 30 + 144, test: 'UV Test', matched: true, samples: 10 });
    expect(uv(50).minutes).toBe(30 + 720);
    expect(rowMinutes(LOGIC_SHEET_RULE.standardTimes[0].steps, 10, 5)).toBe(30 + 2 * 70);
  });
  it('times each test from its Time Calculation row; names the sheet lacks take its last row, Zero Hour Test', () => {
    const cases: [string, string, number, boolean][] = [
      // Names as typed in LG's test logs.
      ['Hot & Cold Cycle Test', 'Heat & Cold', 100, true],
      ['Hot & Cold  cycle test', 'Heat & Cold', 100, true],
      ['Cold-heat cycle', 'Heat & Cold', 100, true],
      ['Cold & Heat resistance test (Hot & Cold Cycle) (T10)', 'Heat & Cold', 100, true],
      ['Ice Tray Twist Test (Hot & cold)', 'Heat & Cold', 100, true],
      ['Heat ResistanceTest  (T12)', 'Heat Resistance', 100, true],
      ['Cold Resistance Test (T13)', 'Cold Resistance', 100, true],
      ['Heat shock', 'Thermal Shock Test', 102, true],
      ['THB Test', 'THB Test', 112, true],
      ['High temperature and humidity', 'THB Test', 112, true],
      ['Constant temp & Humidity test', 'THB Test', 112, true],
      ['Ultraviolet Rays Test', 'UV Test', 102, true],
      ['Salt spray experiment', 'Salt Spray Test (SST)', 100, true],
      ['Corrosion Resistance Test (T19)', 'Cyclic Corrosion Test (CCT)', 100, true],
      ['Tensile Strength (T6)', 'Tensile Strength', 97, true],
      ['Elongation (t7)', 'Elongation', 97, true],
      ['Bursting Pressure Test', 'Burst Test', 104, true],
      ['Fatigue Strength Test', 'Fatigue Test', 104, true],
      ['Anti Chemical Test', 'Chemical Resistance Test', 97, true],
      ['Alkalic Resistance Test', 'Chemical Resistance Test', 97, true],
      ['Test of cross-cut / Adhesive', 'Tape Test', 98, true],
      ['Boiling Water Test', 'Boiling Water Test', 100, true],
      ['Heat-resistant hot water test (T21)', 'Boiling Water Test', 100, true],
      ['Stress-resistance Test', 'Stress Resistance Test', 107, true],
      ['Flame Retardant Extinguishability', 'Inflammability Test', 98, true],
      // Not in the sheet: timed as Zero Hour Test.
      ['Withstand Voltage', 'Zero Hour Test', 99, false],
      ['Pencil Hardness Test', 'Zero Hour Test', 99, false],
      ['Humidity', 'Zero Hour Test', 99, false],
      // "uv" only at the start of a word: not inside other words.
      ['Pressure vuvu', 'Zero Hour Test', 99, false],
    ];
    for (const [testName, test, minutes, matched] of cases)
      expect([testName, standardTimeFor({ testName }, LOGIC_SHEET_RULE)]).toEqual([testName, { test, minutes, matched, samples: 5 }]);
    const u = utilization(['THB Test', 'Elongation (t7)', 'Withstand Voltage'].map((testName) => ({ start: at(9), end: at(10), testName })), day);
    expect(u).toMatchObject({ testsCounted: 3, testsMatched: 2 });
    expect(u.assignedHours * 60).toBe(112 + 97 + 99);
  });
  it('lists the last 7 working days up to a day (Mon–Sat), oldest first', () => {
    const days = lastWorkingDays(at(12), LOGIC_SHEET_RULE.workingDays);
    // Mon 2 Nov back to Mon 26 Oct, skipping Sunday 1 Nov.
    expect(days.map((d) => new Date(d.start).toDateString())).toEqual(['Mon Oct 26 2026', 'Tue Oct 27 2026', 'Wed Oct 28 2026', 'Thu Oct 29 2026', 'Fri Oct 30 2026', 'Sat Oct 31 2026', 'Mon Nov 02 2026']);
    expect(days.at(-1)).toEqual({ start: day.start, end: day.start + 24 * H - 1 });
  });
  it("colours by LG's bands: more than 80% green, 60–80% yellow, less than 60% red (on the percentage shown)", () => {
    expect([100, 81, 80.6, 80.4, 80, 60, 59.6, 59.4, 0].map((p) => utilizationBand(p))).toEqual(['green', 'green', 'green', 'yellow', 'yellow', 'yellow', 'yellow', 'red', 'red']);
  });
  it('splits the shift into lunch, tea and meeting time and productive time', () => {
    expect(shiftHours({ workingDays: 10 }, LOGIC_SHEET_RULE)).toEqual({ shift: 80, breaks: 12.5, productive: 67.5 });
  });
  it('takes its values from dashboard-config.json, keeping the sheet values for anything invalid', () => {
    expect(parseConfig({}).utilization).toEqual(LOGIC_SHEET_RULE);
    expect(parseConfig({ utilization: { mode: 'coverage', minutesPerTest: 60 } }).utilization).toEqual(LOGIC_SHEET_RULE);
    const steps = { preparation: 4, setupLoading: 5, monitoring: 20, unloading: 5, measurement: 6, analysis: 5, report: 10, upload: 5 };
    const rows = [{ test: 'Drop', match: ['drop'], ...steps }, { test: 'Bad', match: [], ...steps }, { test: 'No steps', match: ['x'] }, { test: 'Old', minutes: 30, match: ['y'] }];
    expect(
      parseConfig({ utilization: { baseSamples: 4, defaultTest: 'Drop', shiftMinutes: 540, breakMinutes: 60, workingDays: [5, 1, 9, 1], standardTimes: rows } }).utilization,
    ).toEqual({ baseSamples: 4, defaultTest: 'Drop', shiftMinutes: 540, breakMinutes: 60, workingDays: [1, 5], standardTimes: [{ test: 'Drop', match: ['drop'], steps }] });
    expect(parseConfig({ utilization: { standardTimes: [] } }).utilization.standardTimes).toBe(LOGIC_SHEET_RULE.standardTimes);
    // The shipped public/dashboard-config.json carries the workbook's values.
    expect(parseConfig(JSON.parse(readFileSync('public/dashboard-config.json', 'utf8'))).utilization).toEqual(LOGIC_SHEET_RULE);
    expect(parseConfig({ utilization: { baseSamples: 0, breakMinutes: 600, workingDays: [] } }).utilization).toEqual(LOGIC_SHEET_RULE);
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

  it('ties tests to people, newest first, with counts, active tests and standard test time', () => {
    const view = buildWorkforce({ ...base, inspectorDepartments: [] });
    expect(view.people.map((p) => p.person.id)).toEqual(['asha']);
    const asha = view.people[0];
    expect(asha.tests.map((t) => t.id)).toEqual(['t3', 't2', 't1']);
    expect(asha.counts).toEqual({ scheduled: 1, inProgress: 1, completed: 1 });
    expect(asha.activeTests).toBe(1);
    // t1, t2 and t3 start on the day; their names are not in the sheet, so each is a Zero Hour Test (99 min, 2 samples → 5).
    expect(asha.testsCounted).toBe(3);
    expect(asha.tests[0].standard).toEqual({ minutes: 99, test: 'Zero Hour Test', matched: false, samples: 5 });
    expect(asha.assignedHours * 60).toBeCloseTo(3 * 99, 6);
    expect(asha.utilization).toBeCloseTo((297 / 405) * 100, 6);
    expect(view.utilizationRule).toEqual(LOGIC_SHEET_RULE);
    // The trend: 7 working days; today matches the card. The 'old' test (Sat 31 Oct 18:00 → Sun 1 Nov 04:00, outside the
    // range, so not on the card) counts on Saturday: prep 7 + setup 10 + 30 min monitoring (Zero Hour Test) of 405.
    expect(asha.trend).toHaveLength(7);
    expect(asha.trend.at(-1)).toEqual({ day: day.start, percent: asha.utilization });
    expect(asha.trend.at(-2)!.percent).toBeCloseTo((47 / 405) * 100, 6);
    expect(asha.tests.map((t) => t.id)).not.toContain('old');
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
