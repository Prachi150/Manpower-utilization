import { describe, expect, it } from 'vitest';
import { DEFAULT_ENTRY_NAME, defaultSettings, formPeopleOf, parseSettings, productiveMinutes, settingsProblems, shiftLength, toOtherWorkMaps, toUtilizationRule, type DashboardSettings } from './dashboardSettings';
import { DEFAULT_OTHER_WORK } from './otherWork';
import { LOGIC_SHEET_RULE, standardTimeFor } from './utilization';

const clone = (s: DashboardSettings): DashboardSettings => JSON.parse(JSON.stringify(s));

describe('dashboard settings (Settings page → IOsense UserConfig)', () => {
  it("defaults to the dashboard's values today and converts back to the same utilization rule", () => {
    const d = defaultSettings();
    expect(d.shift).toEqual({ start: '09:00', end: '17:00', breaks: [{ label: 'Lunch, tea and morning meeting', minutes: 75 }], workingDays: [1, 2, 3, 4, 5, 6] });
    expect(d.utilization.bands).toEqual({ green: 80, yellow: 60 });
    expect(d.people).toEqual({ mode: 'all', contactIds: [] });
    // The manpower form's dropdown, from the config file's labels; no contact picked (found by name).
    expect(d.otherWork.people).toHaveLength(7);
    expect(d.otherWork.people[0]).toEqual({ value: 'yadwinderSingh', label: 'Yadwinder Singh', contactId: '' });
    expect(toOtherWorkMaps(d)).toEqual({ labels: DEFAULT_OTHER_WORK.labels, people: {} });
    expect(productiveMinutes(d.shift)).toBe(405);
    // The default is its own entry, starting from Zero Hour Test's times; Zero Hour Test stays a sheet row.
    expect(d.utilization.defaultSteps).toEqual(LOGIC_SHEET_RULE.standardTimes.find((r) => r.test === 'Zero Hour Test')!.steps);
    expect(d.utilization.standardTimes).toEqual(LOGIC_SHEET_RULE.standardTimes);
    const rule = toUtilizationRule(d);
    expect(rule).toEqual({
      ...LOGIC_SHEET_RULE,
      defaultTest: DEFAULT_ENTRY_NAME,
      standardTimes: [...LOGIC_SHEET_RULE.standardTimes, { test: DEFAULT_ENTRY_NAME, match: [], steps: d.utilization.defaultSteps }],
    });
    // Same times as the dashboard today: a name in no row → 99 min from the default; "Zero Hour Test" → its own row.
    expect(standardTimeFor({ testName: 'Withstand Voltage' }, rule)).toEqual({ minutes: 99, test: DEFAULT_ENTRY_NAME, matched: false, samples: 5 });
    expect(standardTimeFor({ testName: 'Zero Hour Test' }, rule)).toEqual({ minutes: 99, test: 'Zero Hour Test', matched: true, samples: 5 });
    expect(standardTimeFor({ testName: 'Other tests' }, rule).matched).toBe(false);
    expect(settingsProblems(d)).toEqual([]);
    // Editing the defaults never changes the dashboard's own rule.
    d.utilization.standardTimes[0].steps.preparation = 99;
    expect(LOGIC_SHEET_RULE.standardTimes[0].steps.preparation).toBe(8);
  });

  it("turns the config file's form block into rows and back: overrides keep their contact, values without a label get one", () => {
    const rows = formPeopleOf({ labels: { hemraj: 'Hemraj' }, people: { hemraj: 'c-1', rahulSharma: 'c-2' } });
    expect(rows).toEqual([
      { value: 'hemraj', label: 'Hemraj', contactId: 'c-1' },
      { value: 'rahulSharma', label: 'Rahul Sharma', contactId: 'c-2' },
    ]);
    const s = { ...defaultSettings(), otherWork: { people: [...rows, { value: ' ', label: 'x', contactId: 'c-3' }, { value: 'omPrakash', label: ' ', contactId: ' ' }] } };
    expect(toOtherWorkMaps(s)).toEqual({ labels: { hemraj: 'Hemraj', rahulSharma: 'Rahul Sharma', omPrakash: 'Om Prakash' }, people: { hemraj: 'c-1', rahulSharma: 'c-2' } });
  });

  it('works out the shift length, including a night shift that ends the next day', () => {
    expect(shiftLength('09:00', '17:00')).toBe(480);
    expect(shiftLength('21:00', '05:00')).toBe(480);
    expect(shiftLength('06:30', '14:45')).toBe(495);
    expect(shiftLength('9:00', '17:00')).toBeNull();
    const night = { ...defaultSettings().shift, start: '22:00', end: '06:00', breaks: [{ label: 'Lunch', minutes: 30 }, { label: 'Tea', minutes: 15 }] };
    expect(productiveMinutes(night)).toBe(435);
    expect(toUtilizationRule({ ...defaultSettings(), shift: night })).toMatchObject({ shiftMinutes: 480, breakMinutes: 45 });
  });

  it('reads a stored record back, keeping defaults for anything missing or malformed', () => {
    const d = defaultSettings();
    const saved = clone(d);
    saved.shift = { start: '08:00', end: '16:30', breaks: [{ label: 'Lunch', minutes: 30 }], workingDays: [5, 1, 1, 9] };
    saved.people = { mode: 'selected', contactIds: ['c1', 'c2', 'c1', ''] };
    saved.utilization.standardTimes = saved.utilization.standardTimes.slice(0, 2);
    expect(parseSettings(JSON.parse(JSON.stringify(saved)), d)).toEqual({
      ...saved,
      shift: { ...saved.shift, workingDays: [1, 5] },
      people: { mode: 'selected', contactIds: ['c1', 'c2'] },
    });
    expect(parseSettings(null, d)).toEqual(d);
    expect(parseSettings({ shift: { start: 'noon', breaks: 'x' }, people: { mode: 'some' }, utilization: { bands: { green: 'high' }, baseSamples: 2.5, defaultSteps: { upload: 5 } } }, d)).toEqual(d);
    // A record saved before the default had its own entry named a row: that row's times become the default.
    expect(parseSettings({ utilization: { defaultTest: 'THB Test' } }, d).utilization.defaultSteps).toEqual(d.utilization.standardTimes.find((r) => r.test === 'THB Test')!.steps);
    // The form's rows: a value is required, a missing label is made from it, a missing contact is "find by name"; a record without the block keeps the defaults.
    expect(parseSettings({ otherWork: { people: [{ value: ' hemraj ', contactId: 'c-1' }, { value: '', label: 'x' }, { value: 'omPrakash', label: 'Om P.', contactId: 7 }, 'bad'] } }, d).otherWork.people).toEqual([
      { value: 'hemraj', label: 'Hemraj', contactId: 'c-1' },
      { value: 'omPrakash', label: 'Om P.', contactId: '' },
    ]);
    expect(parseSettings({ otherWork: { people: [] } }, d).otherWork.people).toEqual([]);
    expect(parseSettings({ otherWork: {} }, d).otherWork).toEqual(d.otherWork);
  });

  it('lists what stops a save', () => {
    const s = clone(defaultSettings());
    s.shift.end = s.shift.start;
    s.shift.breaks.push({ label: ' ', minutes: 10 });
    s.shift.workingDays = [];
    s.utilization.bands = { green: 50, yellow: 60 };
    s.utilization.baseSamples = 0;
    s.utilization.standardTimes[1].test = s.utilization.standardTimes[0].test;
    s.utilization.standardTimes[2].match = [' '];
    s.utilization.standardTimes[3].steps.monitoring = NaN;
    s.utilization.defaultSteps.upload = -1;
    s.utilization.standardTimes[4].test = DEFAULT_ENTRY_NAME;
    s.people = { mode: 'selected', contactIds: [] };
    s.otherWork.people = [{ value: 'hemraj', label: 'Hemraj', contactId: '' }, { value: ' ', label: '', contactId: '' }, { value: 'HEMRAJ', label: '', contactId: '' }];
    expect(settingsProblems(s)).toEqual([
      'Shift start and end are the same time.',
      'Every break needs a name.',
      'Pick at least one working day.',
      'The green limit must be above the yellow limit.',
      'Samples per standard time must be a whole number, 1 or more.',
      'Two test rows have the same name.',
      'Every test row needs at least one match word.',
      'Step minutes must be 0 or more.',
      'Select at least one person, or show everyone.',
      'Every manpower form row needs the value the form stores.',
      'Two manpower form rows have the same value.',
    ]);
  });
});
