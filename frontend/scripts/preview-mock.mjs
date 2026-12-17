#!/usr/bin/env node
/**
 * PREVIEW ONLY – never shipped to LG (package-lg.mjs doesn't copy it).
 *
 * Serves the built dashboard (out/) together with a stand-in IOsense API on the same address, so
 * the dashboard can be tried outside LG's network. The API follows the recorded contract
 * (iosense.md §2): SSO exchange, contacts + custom columns, paged LGEC/testLogs, RTMS tables
 * (table/getRows3), and the
 * "Invalid Authorization Bearer" reply. For the Settings page (/settings) it also keeps UserConfig
 * records in memory (iosense.md §2.5): one demo user, lost on restart, shared by everyone using the
 * preview. Every person, email and test is made up (".example"
 * domains); tests are generated around today, so every date range has data.
 *
 *   npm run build && npm run preview          # port 7550
 *   PORT=7551 FAIL_DEVICES=Non_Chamber_Tests,Result_Upload node scripts/preview-mock.mjs
 *
 * Open  <address>/?token=demo   (any token works except "bad", which IOsense would refuse).
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(frontend, 'out');
const port = Number(process.env.PORT ?? 7550);
const failing = new Set((process.env.FAIL_DEVICES ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const SESSION = 'eyJ.preview.session';

if (!existsSync(join(root, 'index.html'))) {
  console.error('No build in out/. Run: npm run build');
  process.exit(1);
}

/* ------------------------------------------------------------------ made-up data */

let seed = 20261102;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};
const pick = (a) => a[Math.floor(rand() * a.length)];
const H = 3_600_000;
const DAY = 24 * H;
// Midnight IST today, so "Today" always has tests.
const IST = 5.5 * H;
const today = Math.floor((Date.now() + IST) / DAY) * DAY - IST;
const iso = (t) => new Date(t).toISOString();

const DEPT_KEY = 'custom_department_00000000-preview';
const person = (id, first, last, emails, dept, extra = {}) => ({
  _id: id, name: { first, last }, emails, mobiles: [], jobTitle: '', organisation: 'LG',
  customColumnValues: dept ? { [DEPT_KEY]: dept } : {}, timeCreated: '2025-01-01T00:00:00Z', ...extra,
});
const CONTACTS = [
  person('p-asha', 'Asha Verma', ' ', ['Asha.Verma@lab.example'], 'QA Lab'),
  person('p-ravi', 'Ravi Kumar', ' ', ['ravi.kumar@lab.example'], 'Engineer'),
  person('p-meera-old', 'Meera', ' ', ['m.iyer@lab.example'], null, { timeCreated: '2024-05-01T00:00:00Z' }),
  person('p-meera', 'Meera', 'Iyer', ['meera.iyer@lab.example', 'm.iyer@lab.example'], 'REF R&D'),
  person('p-neha-g', 'Neha Gupta', ' ', ['neha.gupta@lab.example'], 'Engineer'),
  person('p-neha-r', 'Neha Rao', ' ', ['neha.rao@lab.example'], 'QA Lab'),
  person('p-kiran', 'Kiran Das', ' ', ['kiran.das@lab.example'], 'QA Lab'),
  person('p-sunil', 'Sunil  Mehta ', ' ', ['sunil.mehta@lab.example'], null, { jobTitle: 'Team Leader' }),
  person('p-priya', 'Priya Nair', ' ', ['priya.nair@lab.example'], '⁠TL Lab'),
  person('p-arjun', 'Arjun Rao', ' ', ['arjun.rao@lab.example'], 'REF R&D'),
  person('p-vikram', 'Vikram Singh', ' ', ['vikram.singh@lab.example'], 'QA Lab'), // no tests: RTMS operator and uploader only
  person('p-deepa', 'Deepa Shah', ' ', ['deepa.shah@lab.example'], 'HOD'), // no tests: approves plans and reports (RTMS only)
  person('p-vendor', 'Test Account', ' ', ['test.account@vendor.example'], 'Admin'), // not lab staff
];
const COLUMNS = [{ columnName: 'Department', columnKey: DEPT_KEY, options: { choices: ['QA Lab', '⁠TL Lab', 'Engineer', 'HOD', 'REF R&D'] } }];

// How each person's name is typed in test logs (free text, as in LG's form), and how busy they are.
const INSPECTORS = [
  { typed: ['asha.verma@lab.example', 'Asha Verma', 'ASHA VERMA'], load: 1.0 },
  { typed: ['Ravi Kumar'], load: 0.6 },
  { typed: ['Meera Iyer', 'M.Iyer@Lab.Example'], load: 0.9 },
  { typed: ['Neha Gupta'], load: 0.5 },
  { typed: ['neha.rao@lab.example'], load: 0.4 },
  { typed: ['Kiran'], load: 0.7 }, // first name only, unique
  { typed: ['Sunil Mehta'], load: 0.5 },
  { typed: ['Priya Nair'], load: 0.3 },
  { typed: ['Arjun'], load: 0.6 },
  // Unmatched: shared first name, unknown name, email not in contacts, blank.
  { typed: ['Neha'], load: 0.2 },
  { typed: ['Rahul'], load: 0.15 },
  { typed: ['temp.user@lab.example'], load: 0.1 },
  { typed: [''], load: 0.05 },
];
const DEVICES = ['LGPLC_J1', 'LGPLC_K1', 'LGPLC_H1', 'LGPLC_E1', 'LGPLC_N1', 'LGPLC_M1', 'LGPLC_L1', 'LGPLC_A1', 'LGPLC_G1', 'LGPLC_D1', 'LGPLC_B1', 'LGPLC_C1', 'Non_Chamber_Tests'];
const SHORT = ['Hardness measurement', 'Ultrasonic thickness gauge', 'Drop test', 'Spike test', 'Dye penetrant test', 'Visual weld inspection'];
const DAYLONG = ['Thermal Shock Test', 'Voltage variation cycle', 'ON-OFF cycle test', 'Heat shock', 'Moisture test'];
const LONG = ['THB Test', 'Salt spray test', 'High temperature and humidity'];
const PARTS = [['PCB Assembly, Main', 'EBR00000101'], ['Power Cord Assembly', 'EAD00000202'], ['Door gasket', 'MDS00000303'], ['Fan motor', 'EAU00000404'], ['Compressor', 'TCA00000505']];
const CATEGORIES = ['AC - Air Conditioner', 'REF - Refrigerator', 'WashingMachine', 'MWO-Microwave'];
const SUPPLIERS = ['Supplier A', 'Supplier B', 'INHOUSE'];

const LOGS = [];
let n = 0;
for (const insp of INSPECTORS) {
  // About 90 days back to 14 days ahead; busier people start tests more often.
  for (let t = today - 90 * DAY; t < today + 14 * DAY; t += (0.4 + rand() * 2.2) * DAY / insp.load) {
    const kind = rand();
    const [name, hours] = kind < 0.6 ? [pick(SHORT), 1 + Math.floor(rand() * 7)] : kind < 0.9 ? [pick(DAYLONG), 24 + Math.floor(rand() * 48)] : [pick(LONG), 21 * 24];
    const start = t + Math.floor(rand() * 20) * H;
    const end = start + hours * H;
    const [partName, partNumber] = pick(PARTS);
    const bench = rand() < 0.3;
    const now = Date.now();
    // Stored statuses lag reality, as in LG's data.
    const status = end <= now ? (rand() < 0.6 ? 'Completed' : 'Not Started') : start <= now ? (rand() < 0.7 ? 'In Progress' : 'Not Started') : 'Not Started';
    n++;
    LOGS.push({
      _id: `preview-${n}`,
      devID: bench ? 'Non_Chamber_Tests' : pick(DEVICES.slice(0, 12)),
      planId: `LG_REL_PREVIEW_${100 + n}`,
      itemId: `LG_LG_REL_PREVIEW_${100 + n}_1`,
      productCategory: pick(CATEGORIES),
      testType: pick(['Reliability', 'Reliability', 'MP', 'testPlan']),
      partName, partNumber, supplierName: pick(SUPPLIERS), rndTesting: 'False',
      testName: name,
      inspector: pick(insp.typed),
      sampleQuantityTested: pick([2, 3, 5]),
      sampleQuantityDestroyed: 0,
      startDateTime: iso(start), endDateTime: iso(end),
      plannedDuration: rand() < 0.2 ? hours : null,
      status, alerDetails: [], createdAt: iso(start - DAY),
    });
  }
}
LOGS.sort((a, b) => Date.parse(a.startDateTime) - Date.parse(b.startDateTime));

// RTMS tables (getRows3 shape): plans with approval stages, approvals, result reports and uploads over the last 60 days.
const mail = (id) => CONTACTS.find((c) => c._id === id).emails[0].toLowerCase();
const STAGES = [['Lab PIC', ['p-kiran', 'p-asha']], ['Product Incharge', ['p-deepa']], ['R&D TL', ['p-arjun']]];
const REQUESTERS = ['p-ravi', 'p-meera', 'p-sunil', 'p-priya'];
const OPERATORS = ['p-neha-g', 'p-kiran', 'p-vikram', 'p-asha'];
const UPLOADERS = ['p-neha-r', 'p-kiran', 'p-priya', 'p-vikram'];
const tableRow = (devID, id, at, data) => ({ _id: id, devID, isUploadedFromExcel: false, createdAt: iso(at), data, __v: 0 });
// Report links (Result_Plan D2) point at this server, whatever its address; filled in per request.
const REPORTS = '{origin}/preview-reports';
const TABLES = { Test_Plan: [], Test_Plan_Approval: [], Result_Plan: [], Result_Plan_Approval: [], Result_Upload: [] };
for (let i = 1; i <= 45; i++) {
  const planId = `LG_REL_PREVIEW_P${i}`;
  const uploaded = today - Math.floor(rand() * 60) * DAY + (9 + Math.floor(rand() * 8)) * H;
  const [part] = pick(PARTS);
  const name = `${part} – ${pick(['reliability', 'endurance', 'change point', 'new supplier'])} plan`;
  // How far through its stages the plan is: 0..3 approved (3 = fully approved).
  const done = Math.min(3, Math.floor(rand() * 4.5));
  let at = uploaded;
  for (let s = 0; s < done; s++) {
    at += (2 + rand() * 40) * H;
    if (at > Date.now()) break;
    TABLES.Test_Plan_Approval.push(tableRow('Test_Plan_Approval', `pa-${i}-${s}`, at, { D0: planId, D1: STAGES[s][0], D2: '', D3: 'APPROVED', D4: mail(pick(STAGES[s][1])), D5: `${String(s + 1).padStart(3, '0')}-x` }));
  }
  const current = done < 3 ? STAGES[done][0] : 'None';
  TABLES.Test_Plan.push(tableRow('Test_Plan', `tp-${i}`, uploaded, {
    D0: planId, D2: name, D4: part, D7: uploaded,
    D13: done < 3 ? `Test Plan Under Approval : ${current}` : 'Test Plan Approved', D14: current,
    D19: Object.fromEntries(STAGES.map(([label, ids]) => [label, ids.map((id) => ({ email: mail(id), name: 'x' }))])),
    D20: mail(pick(OPERATORS)), D21: mail(pick(REQUESTERS)), D22: [],
  }));
  if (done === 3) {
    // Approved plans get result uploads, and some a result report waiting at HOD.
    for (let u = 0; u < 1 + Math.floor(rand() * 3); u++) {
      const t = at + (6 + rand() * 72) * H;
      if (t < Date.now()) TABLES.Result_Upload.push(tableRow('Result_Upload', `ru-${i}-${u}`, t, { D0: `${planId}_${u + 1}`, D1: planId, D2: pick([...SHORT, ...DAYLONG]), D3: 'IEC 60068', D29: mail(pick(UPLOADERS)) }));
    }
    const asked = at + (24 + rand() * 96) * H;
    if (asked < Date.now()) {
      const approved = rand() < 0.5;
      // Every 4th plan also has an earlier, superseded report: the dashboard must link the newest.
      if (i % 4 === 0) TABLES.Result_Plan.push(tableRow('Result_Plan', `rp-${i}-v1`, asked - 2 * DAY, {
        D0: `RES_PREVIEW_${i}_V1`, D1: planId, D4: asked - 2 * DAY, D6: 'None', D7: {}, D8: mail(pick(REQUESTERS)), D10: part, D13: name,
        D2: `${REPORTS}/test-plan-report-${planId}-superseded`,
      }));
      TABLES.Result_Plan.push(tableRow('Result_Plan', `rp-${i}`, asked, {
        D0: `RES_PREVIEW_${i}`, D1: planId, D4: asked, D6: approved ? 'None' : 'HOD', D7: { HOD: [{ email: mail('p-deepa'), name: 'x' }] },
        D8: mail(pick(REQUESTERS)), D10: part, D13: name,
        D2: `${REPORTS}/test-plan-report-${planId}`,
      }));
      if (approved) TABLES.Result_Plan_Approval.push(tableRow('Result_Plan_Approval', `rpa-${i}`, Math.min(Date.now(), asked + 20 * H), { D0: `RES_PREVIEW_${i}`, D1: 'HOD', D2: '', D3: 'APPROVED', D4: mail('p-deepa') }));
    }
  }
}

// The manpower form's table (iosense.md §2.6): other work as hours. People as the form's dropdown stores them (camel case
// of the name, as LG's form does), several entries a row, several rows a day, and the test row, which the dashboard ignores.
const FORM_PEOPLE = ['ashaVerma', 'kiranDas', 'vikramSingh', 'deepaShah', 'priyaNair', 'arjun', 'rahulVerma'];
const FORM_TASKS = ['Meetings', 'Calibration', 'Audit preparation', '5S', 'Training', 'Equipment maintenance', 'Sample collection', 'Customer visit'];
TABLES.Manpower_workload = [
  tableRow('Manpower_workload', '6b239b404657c24198a9633c', today + 13 * H, {
    D0: today + 13 * H, D4: 'THIS IS A TEST ENTRY',
    D1: '["yadwinderSingh","neerajPathak","vijaySingh","jaspreetSingh","omPrakash","gajender","hemraj"]',
    D2: '["Meetings","TEST","TEST","TEST","TEST","TEST","TEST"]', D3: '["2","3","4","5","6","7","8"]',
  }),
];
for (let d = 60; d >= 0; d--) {
  const day = today - d * DAY;
  if (new Date(day + IST).getUTCDay() === 0) continue; // Sunday
  for (let r = 0; r < 1 + Math.floor(rand() * 2); r++) {
    const n = 1 + Math.floor(rand() * 4);
    const who = Array.from({ length: n }, () => pick(FORM_PEOPLE));
    const what = who.map(() => pick(FORM_TASKS));
    const hours = who.map(() => pick(['0.5', '1', '1.5', '2', '3', '4']));
    const at = day + (9 + r * 4 + Math.floor(rand() * 3)) * H;
    if (at > Date.now()) continue;
    TABLES.Manpower_workload.push(tableRow('Manpower_workload', `mw-${d}-${r}`, at, { D0: at, D1: JSON.stringify(who), D2: JSON.stringify(what), D3: JSON.stringify(hours), D4: pick(['', '', 'Daily log', 'Lab closed early']) }));
  }
}

// Every 3rd test runs under a plan that has a result report, so completed tests show "Open report".
const reported = [...new Set(TABLES.Result_Plan.map((r) => r.data.D1))];
LOGS.forEach((log, k) => {
  if (k % 3 === 0 && reported.length) log.planId = reported[k % reported.length];
});

/* ------------------------------------------------------------------ server */

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.png': 'image/png' };
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const fileFor = (pathname) => {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  const c = resolve(root, '.' + decoded);
  if (c !== root && !c.startsWith(root + sep)) return null;
  return [c, c + '.html', join(c, 'index.html')].find(isFile) ?? null;
};
// A banner on every page, so nobody mistakes this for LG's data. CSS only, so React's hydration is untouched.
const BANNER = '<style>body::before{content:"PREVIEW · made-up data, not IOsense";position:fixed;z-index:9999;bottom:12px;right:12px;padding:6px 10px;border-radius:6px;background:#b45309;color:#fff;font:600 12px system-ui,sans-serif;pointer-events:none}</style>';

const send = (res, status, body, type = 'application/json; charset=utf-8') =>
  res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }).end(typeof body === 'string' ? body : JSON.stringify(body));
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(JSON.parse(b || 'null')); } catch { ok(null); } }); });
const originOf = (req) => `${String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0]}://${req.headers.host}`;
const later = (ms) => new Promise((r) => setTimeout(r, ms));

/** UserConfig records saved from the Settings page, by _id (in memory only). */
const USER_CONFIGS = new Map();

async function api(req, res, path) {
  if (req.method === 'OPTIONS') return res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST' }).end();
  await later(150 + Math.random() * 350); // IOsense isn't instant
  const sso = path.match(/^\/api\/retrieve-sso-token\/(.+)$/);
  if (sso) return send(res, 200, decodeURIComponent(sso[1]) === 'bad' ? { success: false, errors: ['Invalid SSO token'] } : { success: true, token: `Bearer ${SESSION}` });
  if (req.headers.authorization !== `Bearer ${SESSION}`) return send(res, 200, { success: false, errors: ['Invalid Authorization Bearer! please login again'] });
  if (req.method === 'GET' && path === '/api/account/contact') return send(res, 200, { success: true, data: CONTACTS });
  if (req.method === 'GET' && path === '/api/account/contact/customColumns') return send(res, 200, { success: true, data: COLUMNS });
  const logs = path.match(/^\/api\/account\/LGEC\/testLogs\/(\d+)\/(\d+)$/);
  if (logs && req.method === 'PUT') {
    const b = (await readBody(req)) ?? {};
    if (failing.has(b.devID)) return send(res, 500, { success: false, errors: ['Internal server error'] });
    const from = Date.parse(b.startTime), to = Date.parse(b.endTime);
    const rows = LOGS.filter((r) => r.devID === b.devID && Date.parse(r.startDateTime) <= to && Date.parse(r.endDateTime) >= from);
    const [page, limit] = [Number(logs[1]), Number(logs[2])];
    return send(res, 200, { success: true, data: { totalCount: rows.length, data: rows.slice((page - 1) * limit, page * limit) } });
  }
  if (path === '/api/account/table/getRows3' && req.method === 'PUT') {
    const b = (await readBody(req)) ?? {};
    if (failing.has(b.devID)) return send(res, 500, { success: false, errors: ['Internal server error'] });
    const rows = TABLES[b.devID] ?? [];
    const [page, limit] = [Number(b.page) || 1, Number(b.limit) || 25];
    const slice = rows.slice((page - 1) * limit, page * limit).map((r) =>
      typeof r.data.D2 === 'string' && r.data.D2.startsWith('{origin}') ? { ...r, data: { ...r.data, D2: r.data.D2.replace('{origin}', originOf(req)) } } : r);
    return send(res, 200, { success: true, data: { totalCount: rows.length, rows: slice } });
  }
  // Settings page: the signed-in user's UserConfig records (contract: IOsense SDK userConfig / processFlow byType).
  const byType = path.match(/^\/api\/account\/processFlow\/byType\/([^/]+)$/);
  if (byType && req.method === 'GET') {
    const rec = [...USER_CONFIGS.values()].find((r) => r.configType === decodeURIComponent(byType[1]));
    return send(res, 200, rec ? { success: true, data: rec } : { success: false, errors: 'No config found' });
  }
  const userConfig = path.match(/^\/api\/account\/userConfig(?:\/([0-9a-f]{24}))?$/);
  if (userConfig && (req.method === 'POST' || (req.method === 'PUT' && userConfig[1]))) {
    const b = (await readBody(req)) ?? {};
    if (typeof b.configType !== 'string' || !b.configType) return send(res, 422, { success: false, errors: [{ configType: 'Invalid value' }] });
    const now = new Date().toISOString();
    const id = userConfig[1] ?? Array.from({ length: 24 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
    const before = USER_CONFIGS.get(id);
    const rec = { ...before, _id: id, title: b.title ?? '', description: b.description ?? '', configType: b.configType, config: b.config ?? before?.config ?? {}, autoRefresh: false, autoRefreshTimeout: 30, reloadActive: false, added_by: 'preview-user', createdAt: before?.createdAt ?? now, updatedAt: now };
    USER_CONFIGS.set(id, rec);
    return send(res, 200, { success: true, data: rec });
  }
  console.warn(`Refused ${req.method} ${path} – not a read the dashboard should make`);
  return send(res, 405, { success: false, errors: [`${req.method} ${path} is not part of the dashboard's read-only contract`] });
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) return api(req, res, url.pathname);
  if (url.pathname === '/dashboard-config.json') {
    // The shipped settings, pointed at this server (same address, so https previews work too).
    const cfg = JSON.parse(readFileSync(join(root, 'dashboard-config.json'), 'utf8'));
    cfg.iosenseApiUrl = originOf(req);
    cfg.people.includeEmailDomains = ['lab.example'];
    cfg.people.inspectorDepartments = ['QA Lab'];
    return send(res, 200, cfg);
  }
  const report = url.pathname.match(/^\/preview-reports\/([\w-]+)$/);
  if (report) {
    // Stands in for LG's report PDF (http://10.102.120.46:9000/faclonreports/…), which only opens inside LG.
    return send(res, 200, `<!doctype html><meta charset="utf-8"><title>${report[1]}</title>${BANNER}<body style="font:15px system-ui,sans-serif;margin:40px"><h1 style="font-size:18px">Result report (preview)</h1><p>${report[1]}.pdf</p><p>In LG's IOsense this link opens the report PDF.</p></body>`, 'text/html; charset=utf-8');
  }
  const file = fileFor(url.pathname) ?? join(root, '404.html');
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  if (type.startsWith('text/html')) {
    return send(res, fileFor(url.pathname) ? 200 : 404, readFileSync(file, 'utf8').replace('</head>', `${BANNER}</head>`), type);
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}).listen(port, '0.0.0.0', () => {
  console.log(`Manpower Visibility PREVIEW (made-up data) on port ${port}: ${LOGS.length} tests, ${CONTACTS.length} contacts, ${Object.values(TABLES).flat().length} RTMS rows`);
  console.log(`  open http://localhost:${port}/?token=demo`);
  if (failing.size) console.log(`  failing devices/tables: ${[...failing].join(', ')}`);
});
