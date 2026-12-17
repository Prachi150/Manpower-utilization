import { describe, expect, it } from 'vitest';
import { DEFAULT_OTHER_WORK, formLabel, formValueShown, otherHoursIn, toOtherTasks } from './otherWork';
import { parseConfig } from './runtimeConfig';
import { utilization } from './utilization';
import { buildWorkforce } from './workforce';
import type { Person } from '@/types/workforce';

const H = 3_600_000;
const day = { start: Date.parse('2026-12-17T00:00:00+05:30'), end: Date.parse('2026-12-17T23:59:59.999+05:30') };
const at = (hh: number) => day.start + hh * H;

/** A row as getRows3 returns the form's table (iosense.md §2.6). */
const row = (id: string, data: Record<string, unknown>, createdAt = '2026-12-17T08:20:16.085Z') => ({ _id: id, devID: 'Manpower_workload', createdAt, data });

describe('toOtherTasks (the manpower form, table Manpower_workload)', () => {
  it('reads the recorded test row but leaves it out: by its _id, and by its "TEST ENTRY" remark', () => {
    const recorded = row('6b239b404657c24198a9633c', {
      D0: 1797495044000,
      D4: 'THIS IS A TEST ENTRY',
      D1: '["yadwinderSingh","neerajPathak","vijaySingh","jaspreetSingh","omPrakash","gajender","hemraj"]',
      D2: '["Meetings","TEST","TEST","TEST","TEST","TEST","TEST"]',
      D3: '["2","3","4","5","6","7","8"]',
    });
    expect(toOtherTasks([recorded], DEFAULT_OTHER_WORK)).toEqual({ tasks: [], ignored: 1, undated: 0, malformed: 0 });
    expect(toOtherTasks([{ ...recorded, _id: 'another' }], DEFAULT_OTHER_WORK).ignored).toBe(1);
    // With the remark changed, the row's 7 entries are read: one per name, lined up with the tasks and hours.
    const real = toOtherTasks([{ ...recorded, _id: 'r1', data: { ...recorded.data, D4: 'Daily log' } }], DEFAULT_OTHER_WORK);
    expect(real.tasks).toHaveLength(7);
    expect(real.tasks[0]).toEqual({ id: 'r1:0', rowId: 'r1', at: 1797495044000, who: 'yadwinderSingh', title: 'Meetings', hours: 2, remark: 'Daily log' });
    expect(real.tasks[6]).toMatchObject({ who: 'hemraj', title: 'TEST', hours: 8 });
  });
  it('gives one task per entry: the same person several times in a row, several rows a day, decimal hours', () => {
    const rows = [
      row('a', { D0: at(10), D1: '["kiranDas","kiranDas","hemraj"]', D2: '["Meetings","Calibration","Audit"]', D3: '["2","1.5","0.25"]', D4: '' }),
      row('b', { D0: at(15), D1: ['kiranDas'], D2: ['5S'], D3: [1] }),
    ];
    const read = toOtherTasks(rows, { ignoreRowIds: [] });
    expect(read).toMatchObject({ ignored: 0, undated: 0, malformed: 0 });
    expect(read.tasks.map((t) => [t.who, t.title, t.hours, t.remark])).toEqual([
      ['kiranDas', 'Meetings', 2, undefined],
      ['kiranDas', 'Calibration', 1.5, undefined],
      ['hemraj', 'Audit', 0.25, undefined],
      ['kiranDas', '5S', 1, undefined],
    ]);
    expect(otherHoursIn(read.tasks.filter((t) => t.who === 'kiranDas'), day)).toBe(4.5);
    expect(otherHoursIn(read.tasks, { start: at(12), end: day.end })).toBe(1);
  });
  it('leaves out what it cannot read, and counts it: no date, hours missing or not above 0, a name with no task', () => {
    const rows = [
      row('nodate', { D0: '', D1: '["hemraj"]', D2: '["x"]', D3: '["1"]' }, ''),
      row('bad', { D0: at(9), D1: '["hemraj","gajender","omPrakash","vijaySingh"]', D2: '["ok","","no hours","zero"]', D3: '["1","2",null,"0"]' }),
      row('notjson', { D0: at(9), D1: 'hemraj', D2: 'x', D3: '1' }),
    ];
    const read = toOtherTasks(rows, { ignoreRowIds: [] });
    expect(read).toMatchObject({ undated: 1, malformed: 3 });
    expect(read.tasks.map((t) => t.id)).toEqual(['bad:0']);
    // D0 as an ISO string, or missing, falls back to when the row was written.
    expect(toOtherTasks([row('iso', { D0: '2026-12-17T04:30:00.000Z', D1: '["a"]', D2: '["b"]', D3: '["1"]' })], { ignoreRowIds: [] }).tasks[0].at).toBe(at(10));
    expect(toOtherTasks([row('created', { D1: '["a"]', D2: '["b"]', D3: '["1"]' })], { ignoreRowIds: [] }).tasks[0].at).toBe(Date.parse('2026-12-17T08:20:16.085Z'));
  });
  it('turns a form value into the name on its dropdown: the configured label, else the camel case split', () => {
    expect(formLabel('yadwinderSingh', DEFAULT_OTHER_WORK.labels)).toBe('Yadwinder Singh');
    expect(formLabel('OMPRAKASH', DEFAULT_OTHER_WORK.labels)).toBe('Om Prakash');
    expect(formLabel('rahulSharma', {})).toBe('Rahul Sharma');
    expect(formLabel('hemraj', {})).toBe('Hemraj');
    expect(formLabel('neeraj_pathak2', {})).toBe('Neeraj Pathak2');
    expect(formValueShown('rahulSharma', {})).toBe('rahulSharma (Rahul Sharma)');
    expect(formValueShown('Hemraj', {})).toBe('Hemraj');
  });
  it('is configured in dashboard-config.json; a missing block keeps the form on, with LG\'s labels and the test row ignored', () => {
    expect(parseConfig({}).otherWork).toEqual(DEFAULT_OTHER_WORK);
    const cfg = parseConfig({ otherWork: { enabled: false, devID: ' Other_Table ', labels: { x: 'X Y' }, people: { hemraj: 'c-1', bad: 3 }, ignoreRowIds: ['a', ' '] } }).otherWork;
    expect(cfg).toEqual({ enabled: false, devID: 'Other_Table', labels: { x: 'X Y' }, people: { hemraj: 'c-1' }, ignoreRowIds: ['a'] });
  });
});

describe('utilization with other tasks', () => {
  it('adds the hours logged in the form to the standard test time, over the same productive time, not capped', () => {
    const u = utilization([{ start: at(9), end: at(10), testName: 'UV Test', sampleQuantity: 5 }], day, undefined, 3.5);
    expect(u).toMatchObject({ testsCounted: 1, otherHours: 3.5, workingDays: 1 });
    expect(u.testHours * 60).toBeCloseTo(102, 6);
    expect(u.assignedHours * 60).toBeCloseTo(102 + 210, 6);
    expect(u.percent).toBeCloseTo(((102 + 210) / 405) * 100, 6);
    expect(utilization([], day, undefined, 10).percent).toBeCloseTo((600 / 405) * 100, 6);
    expect(utilization([], day, undefined, -1)).toMatchObject({ otherHours: 0, percent: 0 });
  });
});

describe('buildWorkforce with the manpower form', () => {
  const person = (id: string, name: string, department = 'QA Lab'): Person => ({ id, contactIds: [id], name, initials: 'x', emails: [`${id}@lab.example`], department });
  const people = [person('c-kiran', 'Kiran Das'), person('c-hemraj', 'Hemraj Meena'), person('c-neha-g', 'Neha Gupta'), person('c-neha-r', 'Neha Rao'), person('c-vijay', 'Vijay Kumar')];
  const base = { tests: [], people, range: day, asOf: at(12), aliases: {}, inspectorDepartments: [], statuses: [], showEveryone: true };
  const task = (id: string, who: string, hours: number, atMs = at(10), title = 'Meetings') => ({ id, rowId: id, at: atMs, who, title, hours });

  it('ties a form value to a person by its label (full name, or a first name no one else has), an override first; the rest are unmatched', () => {
    const view = buildWorkforce({
      ...base,
      otherTasks: [
        task('1', 'kiranDas', 2), // full name
        task('2', 'kiranDas', 1.5, at(14), 'Calibration'),
        task('3', 'hemraj', 1), // first name, unique
        task('4', 'neha', 1), // first name shared by two people
        task('5', 'vijaySingh', 1), // the label "Vijay Singh" matches no one: an override points it at Vijay Kumar
        task('6', 'rahulSharma', 1), // no one
        task('7', 'kiranDas', 10, day.start - 2 * H), // yesterday: not in the range
      ],
      otherWork: { labels: { vijaySingh: 'Vijay Singh' }, people: { vijaySingh: 'c-vijay' } },
    });
    const by = Object.fromEntries(view.people.map((p) => [p.person.id, p]));
    expect(by['c-kiran'].otherTasks.map((t) => [t.title, t.hours])).toEqual([
      ['Calibration', 1.5],
      ['Meetings', 2],
    ]);
    expect(by['c-kiran']).toMatchObject({ otherHours: 3.5, testHours: 0, assignedHours: 3.5, testsCounted: 0 });
    expect(by['c-kiran'].utilization).toBeCloseTo((210 / 405) * 100, 6);
    expect(by['c-hemraj'].otherHours).toBe(1);
    expect(by['c-vijay'].otherHours).toBe(1);
    expect(by['c-neha-g'].otherTasks).toEqual([]);
    expect(view.unmatched).toEqual([
      { raw: 'neha', tests: 1, reason: 'ambiguous', source: 'work form' },
      { raw: 'rahulSharma (Rahul Sharma)', tests: 1, reason: 'no match', source: 'work form' },
    ]);
    // Kiran's trend: yesterday's 10 h show on its day, today's 3.5 h on today.
    const trend = by['c-kiran'].trend;
    expect(trend[trend.length - 1].percent).toBeCloseTo((210 / 405) * 100, 6);
    expect(trend[trend.length - 2].percent).toBeCloseTo((600 / 405) * 100, 6);
  });
  it('counts a person with only other tasks as active, with work time, and shows them when not showing everyone', () => {
    const view = buildWorkforce({ ...base, showEveryone: false, otherTasks: [task('1', 'hemraj', 2)] });
    expect(view.people.map((p) => p.person.id)).toEqual(['c-hemraj']);
    expect(view.people[0]).toMatchObject({ otherHours: 2, activeTests: 0 });
  });
});
