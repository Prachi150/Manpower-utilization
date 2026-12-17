/**
 * Made-up IOsense data in the recorded shapes (iosense.md §2), for tests only. No real person,
 * email or phone number: ".example" domains never belong to real companies. The dashboard itself
 * has no built-in data.
 *
 * "Now" is 2 Nov 2026, 12:00 IST (06:30 UTC). Today in IST runs 1 Nov 18:30 UTC → 2 Nov 18:30 UTC.
 */
export const NOW = '2026-11-02T06:30:00.000Z';
export const DEPT_KEY = 'custom_department_00000000-test';
const MOBILE = ['+00 00000 00000']; // a phone number that must never appear on the page

const contact = (id: string, first: string, last: string, emails: string[], dept: string | null, created: string, jobTitle = '') => ({
  _id: id,
  name: { first, last },
  emails,
  mobiles: MOBILE,
  jobTitle,
  organisation: 'LG',
  customColumnValues: dept == null ? {} : { [DEPT_KEY]: dept },
  timeCreated: created,
  notes: '',
});

export const CONTACTS = [
  contact('c-asha', 'Asha Verma', ' ', ['Asha.Verma@lab.example'], 'QA Lab', '2025-01-01T00:00:00Z'),
  contact('c-ravi', 'Ravi', ' ', ['ravi.k@lab.example'], '⁠TL Lab', '2025-01-02T00:00:00Z'),
  // Two records of one person, linked by a shared email; the one with a Department wins.
  contact('c-meera-old', 'Meera', ' ', ['m.iyer@lab.example'], null, '2024-06-01T00:00:00Z'),
  contact('c-meera', 'Meera', 'Iyer', ['meera.iyer@lab.example', 'M.Iyer@Lab.Example'], 'REF R&D', '2025-03-01T00:00:00Z'),
  contact('c-neha-g', 'Neha Gupta', ' ', ['neha.g@lab.example'], 'Engineer', '2025-01-03T00:00:00Z'),
  contact('c-neha-r', 'Neha Rao', ' ', ['neha.r@lab.example'], 'Engineer', '2025-01-04T00:00:00Z'),
  // QA Lab with no tests: counted only when QA Lab is in people.inspectorDepartments.
  contact('c-kiran', 'Kiran Das', ' ', ['kiran.das@lab.example'], 'QA Lab', '2025-01-05T00:00:00Z'),
  contact('c-sunil', 'Sunil  Mehta ', ' ', ['sunil.m@lab.example'], null, '2025-01-06T00:00:00Z', 'Team Leader'),
  // No tests: an HOD who approves plans and reports (RTMS only), and a QA Lab member with nothing to do.
  contact('c-deepa', 'Deepa Shah', ' ', ['deepa.shah@lab.example'], 'HOD', '2025-01-08T00:00:00Z'),
  contact('c-vikram', 'Vikram Singh', ' ', ['vikram.singh@lab.example'], 'QA Lab', '2025-01-09T00:00:00Z'),
  // Not lab staff: filtered out by email domain.
  contact('c-vendor', 'Test Account', ' ', ['test.account@vendor.example'], 'Admin', '2025-01-07T00:00:00Z'),
];

export const COLUMNS = [
  { columnName: 'Region', columnKey: 'custom_region_00000000-test', options: { choices: ['North'] } },
  { columnName: 'Department', columnKey: DEPT_KEY, options: { choices: ['QA Lab', '⁠TL Lab', 'Engineer', 'HOD', 'REF R&D'] } },
];

const MIN = 60_000;
const H = 60 * MIN;
const T0 = Date.parse('2026-11-01T18:30:00.000Z'); // 00:00 IST today
const iso = (t: number) => new Date(t).toISOString();

const log = (devID: string, id: string, inspector: string, testName: string, start: number | null, end: number, status: string, extra: object = {}) => ({
  _id: id,
  devID,
  planId: `LG_REL_TEST_${id.toUpperCase()}`,
  itemId: `LG_LG_REL_TEST_${id.toUpperCase()}_1`,
  productCategory: 'REF - Refrigerator',
  categoryId: '00000000-test',
  testType: 'Reliability',
  partName: 'Main PCB',
  supplierName: 'Supplier A',
  partNumber: 'EBR00000001',
  rndTesting: 'False',
  testName,
  inspector,
  sampleQuantityTested: 2,
  sampleQuantityDestroyed: 0,
  startDateTime: start == null ? null : iso(start),
  endDateTime: iso(end),
  plannedDuration: null,
  status,
  alerDetails: [],
  createdAt: iso(T0 - 48 * H),
  ...extra,
});

/** Rows per device. Expected figures for Today are in the spec. */
export const TEST_LOGS: Record<string, ReturnType<typeof log>[]> = {
  LGPLC_J1: [
    // Asha by email, any case: running all day → 100%.
    log('LGPLC_J1', 'asha-thb', 'Asha.Verma@LAB.example', 'THB Test', Date.parse('2026-10-20T04:30:00Z'), Date.parse('2026-11-10T04:30:00Z'), 'In Progress'),
    // Stored "Not Started" but already ended → Completed.
    log('LGPLC_J1', 'asha-heat', 'Asha Verma', 'Heat shock', T0 + 30 * MIN, T0 + 6.5 * H, 'Not Started', { testType: 'MP' }),
  ],
  LGPLC_A1: [
    // Meera: 12 short completed tests overnight (15 min each), newest last. The newest belongs to plan P2, which has a result report.
    ...Array.from({ length: 12 }, (_, i) =>
      log('LGPLC_A1', `meera-${i + 1}`, 'Meera Iyer', `Cycle test ${String(i + 1).padStart(2, '0')}`, T0 + 30 * MIN + i * 20 * MIN, T0 + 45 * MIN + i * 20 * MIN, i % 2 ? 'Completed' : 'Not Started', i === 11 ? { planId: 'LG_REL_TEST_P2' } : {}),
    ),
    // By the merged record's second email; running 10:30–14:30 IST.
    log('LGPLC_A1', 'meera-run', 'M.IYER@lab.example', 'Voltage variation', T0 + 10.5 * H, T0 + 14.5 * H, 'In Progress'),
    // By first name only (no one else is called Meera); later today.
    log('LGPLC_A1', 'meera-s1', 'Meera', 'Spike test', T0 + 15.5 * H, T0 + 17.5 * H, 'Not Started'),
    log('LGPLC_A1', 'meera-s2', 'Meera Iyer', 'ON-OFF cycle', T0 + 18.5 * H, T0 + 19.5 * H, 'Not Started'),
  ],
  LGPLC_L1: [
    // Two people are called Neha: never guessed.
    ...[1, 2, 3].map((i) => log('LGPLC_L1', `neha-${i}`, 'Neha', `Salt spray ${i}`, T0 + i * H, T0 + (i + 1) * H, 'Completed')),
    log('LGPLC_L1', 'unknown-1', 'Unknown Person', 'Moisture test', T0 + 2 * H, T0 + 3 * H, 'Completed'),
    log('LGPLC_L1', 'unknown-2', 'unknown person ', 'Moisture test', T0 + 4 * H, T0 + 5 * H, 'Completed'),
  ],
  LGPLC_K1: [
    log('LGPLC_K1', 'blank-1', '  ', 'Drop test', T0 + 1 * H, T0 + 2 * H, 'Completed'),
    log('LGPLC_K1', 'no-start', 'Asha Verma', 'Broken row', null, T0 + 2 * H, 'Completed'),
  ],
  Non_Chamber_Tests: [
    // Ravi by full name (his whole name is "Ravi"): 14:00–18:00 IST → 4 h.
    log('Non_Chamber_Tests', 'ravi-1', 'Ravi', 'Hardness measurement', T0 + 14 * H, T0 + 18 * H, 'Not Started', { testType: 'MP' }),
    // Sunil: started 08:30 IST, runs into tomorrow. Tensile Strength in the Time Calculation sheet, 10 samples:
    // 30 min monitoring + 67 min of other steps × 10 ÷ 5 = 164 min.
    log('Non_Chamber_Tests', 'sunil-1', 'sunil mehta', 'Tensile strength', T0 + 8.5 * H, T0 + 32.5 * H, 'In Progress', { sampleQuantityTested: 10 }),
  ],
};

/** One page of PUT LGEC/testLogs, filtered to the window like IOsense (overlap). */
export function testLogsPage(body: { devID: string; startTime: string; endTime: string }, page: number, limit: number) {
  const from = Date.parse(body.startTime);
  const to = Date.parse(body.endTime);
  const rows = (TEST_LOGS[body.devID] ?? []).filter((r) => {
    const s = r.startDateTime ? Date.parse(r.startDateTime) : Date.parse(r.endDateTime);
    return s <= to && Date.parse(r.endDateTime) >= from;
  });
  return { totalCount: rows.length, data: rows.slice((page - 1) * limit, page * limit) };
}

/* ------------------------------------------------------------------ RTMS tables (getRows3) */

const row = (devID: string, id: string, createdAt: number, data: Record<string, unknown>) => ({ _id: id, devID, isUploadedFromExcel: false, createdAt: iso(createdAt), data, __v: 0 });
const DAY = 24 * H;

/** Rows per RTMS table, in the recorded getRows3 shape (iosense.md §2.3). Expected figures for Today are in the spec. */
export const TABLES: Record<string, ReturnType<typeof row>[]> = {
  Test_Plan: [
    // Uploaded today: Ravi requested it, Neha Gupta operates it. Lab PIC (Kiran) approved at 10:00; now at Deepa's stage.
    row('Test_Plan', 'tp-1', T0 + 9 * H, {
      D0: 'LG_REL_TEST_P1', D2: 'Door gasket reliability plan', D4: 'Door gasket', D7: T0 + 9 * H,
      D13: 'Test Plan Under Approval : Product Incharge', D14: 'Product Incharge',
      D19: { 'Lab PIC': [{ email: 'kiran.das@lab.example', name: 'x' }], 'Product incharge': [{ email: 'Deepa.Shah@lab.example', name: 'x' }] },
      D20: 'neha.g@lab.example', D21: 'ravi.k@lab.example', D22: [],
    }),
    // Uploaded 10 days ago (outside Today), still waiting for Kiran at Lab PIC.
    row('Test_Plan', 'tp-2', T0 - 10 * DAY, {
      D0: 'LG_REL_TEST_P2', D2: 'Compressor endurance plan', D4: 'Compressor', D7: T0 - 10 * DAY,
      D13: 'Test plan Under approval', D14: 'Lab PIC', D19: { 'Lab PIC': [{ email: 'kiran.das@lab.example', name: 'x' }] },
      D20: 'sunil.m@lab.example', D21: 'ravi.k@lab.example', D22: [],
    }),
  ],
  Test_Plan_Approval: [
    row('Test_Plan_Approval', 'tpa-1', T0 + 10 * H, { D0: 'LG_REL_TEST_P1', D1: 'Lab PIC', D2: '', D3: 'APPROVED', D4: 'kiran.das@lab.example', D5: '001-20261102' }),
    row('Test_Plan_Approval', 'tpa-2', T0 + 11 * H, { D0: 'LG_REL_TEST_P3', D1: 'R&D TL', D2: '', D3: 'APPROVED', D4: 'deepa.shah@lab.example', D5: '002-20261102' }),
  ],
  Result_Plan: [
    // Asha asked for the report at 08:00; it waits at Deepa's HOD stage.
    row('Result_Plan', 'rp-1', T0 + 8 * H, {
      D0: 'RES_TEST_1', D1: 'LG_REL_TEST_P2', D4: T0 + 8 * H, D6: 'HOD', D7: { HOD: [{ email: 'deepa.shah@lab.example', name: 'x' }] },
      D8: 'asha.verma@lab.example', D10: 'Compressor', D13: 'Compressor endurance plan',
      D2: 'http://10.102.120.46:9000/faclonreports/test-plan-report-LG_REL_TEST_P2.pdf',
    }),
  ],
  Result_Plan_Approval: [
    row('Result_Plan_Approval', 'rpa-1', T0 - 3 * DAY, { D0: 'RES_TEST_0', D1: 'QA HOD', D2: '', D3: 'APPROVED', D4: 'deepa.shah@lab.example', D5: '001-20261030' }),
  ],
  Result_Upload: [
    row('Result_Upload', 'ru-1', T0 + 7 * H, { D0: 'ITEM_1', D1: 'LG_REL_TEST_P2', D2: 'Salt spray 48 h', D3: 'IEC 60068', D29: 'neha.r@lab.example' }),
    // A lab address that is no contact: listed under Unmatched names. A vendor address: not lab staff, skipped.
    row('Result_Upload', 'ru-2', T0 + 7 * H, { D0: 'ITEM_2', D1: 'LG_REL_TEST_P2', D2: 'Drop test', D29: 'former.staff@lab.example' }),
    row('Result_Upload', 'ru-3', T0 + 7 * H, { D0: 'ITEM_3', D1: 'LG_REL_TEST_P2', D2: 'Audit', D29: 'auditor@vendor.example' }),
  ],
};

/** The manpower form's table (iosense.md §2.6): other work as hours, D1/D2/D3 lined up by position. Expected figures for Today are in the spec. */
TABLES.Manpower_workload = [
  // The row entered to try the form (its real _id and remark): ignored.
  row('Manpower_workload', '6b239b404657c24198a9633c', T0 + 13 * H, {
    D0: T0 + 13 * H, D4: 'THIS IS A TEST ENTRY',
    D1: '["yadwinderSingh","neerajPathak","vijaySingh","jaspreetSingh","omPrakash","gajender","hemraj"]',
    D2: '["Meetings","TEST","TEST","TEST","TEST","TEST","TEST"]', D3: '["2","3","4","5","6","7","8"]',
  }),
  // Today: Kiran twice (2 h + 1.5 h = 3.5 h → 52% of 405 min), and a value no contact matches.
  row('Manpower_workload', 'mw-1', T0 + 11 * H, { D0: T0 + 11 * H, D1: '["kiranDas","kiranDas","rahulSharma"]', D2: '["Meetings","Calibration","Audit"]', D3: '["2","1.5","3"]', D4: 'Daily log' }),
  // Yesterday (a Sunday): outside Today; on Kiran's trend only.
  row('Manpower_workload', 'mw-0', T0 - 10 * H, { D0: T0 - 10 * H, D1: '["kiranDas"]', D2: '["Stock check"]', D3: '["4"]', D4: '' }),
];

/** One page of PUT table/getRows3 (the whole table; there is no date filter). */
export function tableRowsPage(body: { devID: string; page: number; limit: number }) {
  const rows = TABLES[body.devID] ?? [];
  return { totalCount: rows.length, rows: rows.slice((body.page - 1) * body.limit, body.page * body.limit) };
}
