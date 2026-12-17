import { test, expect, type Page } from '@playwright/test';
import { atFixedNow, GOOD_SSO, openSignedIn, replayIOsense, showAllManpower, useTestConfig } from './replay';

/*
 * Expected for today (2 Nov 2026, IST), from fixtures/iosense.ts. The dashboard opens on Today,
 * Active Manpower among people with assigned tests or other tasks (Meera, Kiran, Asha, Ravi, Sunil), in one list sorted by utilization. The
 * summary cards always count the whole lab list (after department and search): Total 9, Active everyone but Vikram (8). By department:
 *   Engineer     Neha Gupta    operator of a plan uploaded today            (RTMS only)
 *                Neha Rao      uploaded results today                       (RTMS only)
 *   HOD          Deepa Shah    approved a plan today; 2 waiting (plan P1, report RES_TEST_1)
 * Utilization (Time Calculation sheet; 1 Nov is a Sunday, so one working day of 405 productive min):
 *   QA Lab       Asha Verma     33% (THB test running since October: 30 min monitoring; heat shock = Thermal Shock 102 min); 1 running, 1 completed; requested a result report
 *                Kiran Das      52% (3.5 h logged in the manpower form today: 210 min; no tests); approved P1 (Lab PIC) today; P2 waiting for them
 *                Vikram Singh  nothing: idle
 *   REF R&D      Meera Iyer    367% (15 tests not in the sheet, each a Zero Hour Test: 99 min) 2 scheduled, 1 running, 12 completed
 *   Team Leader  Sunil Mehta    15% (Tensile Strength, 10 samples, started today, ends tomorrow: prep + setup (5 + 10) × 2 + 30 min monitoring; jobTitle fallback) 1 running
 *   TL Lab       Ravi           24% (not in the sheet: 99 min) 1 scheduled; requested plan P1 today
 *   Unmatched: Neha (3, two people), Unknown Person (2), blank (1) from test logs; former.staff@lab.example (1) from RTMS;
 *   rahulSharma (1) from the manpower form.
 *   9 people, 8 active, 3 waiting approvals; average utilization over the 5 people with tests or other tasks: 98%.
 */

const card = (page: Page, name: string) => page.getByRole('button', { name: `Open ${name}'s work list` });
const kpi = (page: Page, label: string) => page.locator('p', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::p[1]');

test.beforeEach(async ({ page }) => {
  await atFixedNow(page);
  await useTestConfig(page);
});

test('without a token the page says how to open it (no form); a token added to the address signs in, read-only', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  await page.goto('/');
  const notice = page.getByRole('status', { name: 'Not signed in' });
  await expect(notice).toContainText('Open this dashboard with an IOsense SSO token');
  await expect(notice).toContainText('?token=<SSO token>');
  await expect(page.locator('input')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/00-not-signed-in.png' });

  await page.goto('/?token=wrong');
  await expect(notice).toContainText('SSO token was not accepted: Invalid SSO token');
  expect(page.url()).not.toContain('token=');
  await page.goto(`/?token=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();
  expect(page.url()).not.toContain('token=');

  const logs = calls.filter((c) => c.path.includes('/LGEC/testLogs/'));
  expect(new Set(logs.map((c) => (c.body as { devID: string }).devID)).size).toBe(13);
  // Today's test logs, loaded from 13 days earlier (20 Oct 00:00 IST) for the 7-working-day trend, to the end of today.
  expect(logs[0].body).toEqual({ startTime: '2026-10-19T18:30:00.000Z', endTime: '2026-11-02T18:29:59.999Z', devID: expect.any(String), search: {} });
  expect(calls.some((c) => c.method === 'GET' && c.path === '/api/account/contact')).toBe(true);
  expect(calls.some((c) => c.method === 'GET' && c.path === '/api/account/contact/customColumns')).toBe(true);
  const tables = calls.filter((c) => c.path === '/api/account/table/getRows3');
  expect(new Set(tables.map((c) => (c.body as { devID: string }).devID))).toEqual(
    new Set(['Test_Plan', 'Test_Plan_Approval', 'Result_Plan', 'Result_Plan_Approval', 'Result_Upload', 'Manpower_workload']),
  );
  expect(tables[0].body).toEqual({ devID: expect.any(String), limit: 200, page: 1, rawData: true, exactMatch: false });
  expect(calls.filter((c) => /update|delete|save|create/i.test(c.path))).toEqual([]);
});

test('a ?token= link signs in on open and removes the token from the address bar', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  await openSignedIn(page);
  expect(page.url()).not.toContain('token=');
  expect(calls.filter((c) => c.path.startsWith('/api/retrieve-sso-token/')).map((c) => c.path)).toEqual([`/api/retrieve-sso-token/${GOOD_SSO}`]);
});

test('?token= keeps other address parameters and a "+" in the token', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  await page.goto('/?view=x&token=a+b');
  await expect(page.getByRole('status', { name: 'Not signed in' })).toContainText('SSO token was not accepted');
  expect(new URL(page.url()).search).toBe('?view=x');
  expect(calls.filter((c) => c.path.startsWith('/api/retrieve-sso-token/')).map((c) => c.path)).toEqual(['/api/retrieve-sso-token/a%2Bb']);
});

test('#token= added to an open page signs in without a reload, and is removed from the address bar', async ({ page }) => {
  await replayIOsense(page);
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Not signed in' })).toBeVisible();
  await page.goto(`/#token=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  expect(page.url()).not.toContain('token=');
});

test('the old sso= address forms no longer sign in', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  for (const old of [`/?sso=${GOOD_SSO}`, `/#sso=${GOOD_SSO}`]) {
    await page.goto(old);
    await expect(page.getByRole('status', { name: 'Not signed in' })).toBeVisible();
  }
  expect(calls.filter((c) => c.path.startsWith('/api/retrieve-sso-token/'))).toEqual([]);
});

test('the heading, the default range and Show filter (today, assigned tests and other tasks), one list sorted by utilization, and grouping by department', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Manpower Utilization');
  await expect(page.getByRole('button', { name: /^Today\s*02 Nov 2026 - 02 Nov 2026/ })).toBeVisible();

  // Opens on people with assigned tests or other tasks (the manpower form), Active Manpower picked, highest utilization first.
  const show = page.getByRole('button', { name: /^Show:/ });
  await expect(show).toHaveText('Show:Tests & other tasks');
  await expect(page.getByRole('button', { name: /^Active Manpower/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Kiran Das', 'Asha Verma', 'Ravi', 'Sunil Mehta']);
  // The summary cards count the whole lab list, whatever Show lists: Total is everyone, not the people listed (user, 17 Dec 2026).
  await expect(kpi(page, 'Total Manpower')).toHaveText('9');
  await expect(kpi(page, 'Active Manpower')).toHaveText('8');
  // Approvals waiting are on each person's card, not in a summary card.
  await expect(page.getByRole('button', { name: /^Waiting Approvals/ })).toHaveCount(0);
  await expect(kpi(page, 'Average Utilization')).toHaveText('98%');
  await expect(page.getByRole('button', { name: /^Total Manpower/ })).toHaveAccessibleDescription(
    'from 11 contacts · −1 outside included domains · −1 duplicate Click to show everyone, with or without work in this range',
  );
  // Total Manpower is not "pressed" while Show narrows the list; clicking it lists everyone (card and Show cleared).
  await expect(page.getByRole('button', { name: /^Total Manpower/ })).toHaveAttribute('aria-pressed', 'false');

  // The dropdown: three options with a line each; assigned tests and other tasks ticked.
  await show.click();
  await expect(page.getByText('Show people with')).toBeVisible();
  const tests = page.getByRole('checkbox', { name: /^Assigned tests/ });
  const other = page.getByRole('checkbox', { name: /^Other tasks/ });
  const approvals = page.getByRole('checkbox', { name: /^Approvals/ });
  await expect(tests).toBeChecked();
  await expect(other).toBeChecked();
  await expect(approvals).not.toBeChecked();
  await expect(page.getByText('Inspecting a test in this date range')).toBeVisible();
  await expect(page.getByText('Work logged in the manpower form in this date range')).toBeVisible();
  await expect(page.getByText('Approvals waiting on them, or given in this date range')).toBeVisible();
  // Tests only: Kiran, with other tasks but no test, drops out.
  await other.uncheck();
  await expect(show).toHaveText('Show:Assigned tests');
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Asha Verma', 'Ravi', 'Sunil Mehta']);
  await expect(kpi(page, 'Total Manpower')).toHaveText('9');
  // Tests and approvals: anyone with either, highest utilization first.
  await approvals.check();
  await expect(show).toHaveText('Show:Tests & approvals');
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Kiran Das', 'Asha Verma', 'Ravi', 'Sunil Mehta', 'Deepa Shah']);
  // Approvals only: Kiran (52%) before Deepa (0%).
  await tests.uncheck();
  await expect(show).toHaveText('Show:Approvals');
  await expect(page.locator('h3')).toHaveText(['Kiran Das', 'Deepa Shah']);
  // Other tasks only.
  await other.check();
  await approvals.uncheck();
  await expect(show).toHaveText('Show:Other tasks');
  await expect(page.locator('h3')).toHaveText(['Kiran Das']);
  // Nothing ticked: all manpower.
  await other.uncheck();
  await expect(show).toHaveText('Show:All manpower');
  await show.click();

  await expect(kpi(page, 'Total Manpower')).toHaveText('9');
  // Each card's tooltip (hover or keyboard focus) says how its figure is made up and what a click does: the vendor
  // contact is left out, Meera's two records merge. The line is not on the card itself.
  const tips: [string, string, string][] = [
    ['Total Manpower', 'from 11 contacts · −1 outside included domains · −1 duplicate', 'Click to show everyone, with or without work in this range'],
    ['Active Manpower', '89% have tests, other tasks, approvals or uploads in this range', 'Click to show only people with tests, other tasks, approvals or uploads in this range'],
    ['Average Utilization', 'across 5 people with tests or other tasks', 'Click to show only people with tests or other tasks in this range'],
  ];
  for (const [label, hint, action] of tips) {
    const cardButton = page.getByRole('button', { name: new RegExp(`^${label}`) });
    await expect(cardButton).not.toContainText(hint);
    await expect(cardButton).toHaveAccessibleDescription(`${hint} ${action}`);
    await cardButton.hover();
    await expect(page.getByRole('tooltip').filter({ hasText: hint })).toBeVisible();
  }
  await page.mouse.move(0, 0);
  await page.getByRole('button', { name: /^Total Manpower/ }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tooltip').filter({ hasText: '89% have' })).toBeVisible();
  // No decorative sidebar, no live badge.
  await expect(page.locator('aside')).toHaveCount(0);
  await expect(page.getByText('IOsense live')).toHaveCount(0);
  await expect(kpi(page, 'Active Manpower')).toHaveText('8');
  await expect(kpi(page, 'Average Utilization')).toHaveText('98%');

  // One list, no department sections, highest utilization first; Vikram, with nothing in the range, only under Total.
  await expect(page.locator('main section[aria-label^="Department "]')).toHaveCount(0);
  await expect(page.getByText(/sorted by utilization/)).toHaveCount(0);
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Kiran Das', 'Asha Verma', 'Ravi', 'Sunil Mehta', 'Deepa Shah', 'Neha Gupta', 'Neha Rao']);
  await expect(card(page, 'Vikram Singh')).toHaveCount(0);
  await page.getByRole('button', { name: /^Total Manpower/ }).click();
  await expect(page.getByRole('button', { name: /^Total Manpower/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Kiran Das', 'Asha Verma', 'Ravi', 'Sunil Mehta', 'Deepa Shah', 'Neha Gupta', 'Neha Rao', 'Vikram Singh']);

  // "Group by department" (off by default) splits the list into sections, each sorted by utilization. They always stay open.
  const group = page.getByRole('switch', { name: 'Group by department' });
  await expect(group).toHaveAttribute('aria-checked', 'false');
  await group.click();
  await expect(group).toHaveAttribute('aria-checked', 'true');
  const sections = await page.locator('main section[aria-label^="Department "] > h2').allTextContents();
  expect(sections).toEqual([
    'Engineer2 people · 2 active',
    'HOD1 person · 1 active',
    'QA Lab3 people · 2 active',
    'REF R&D1 person · 1 active',
    'Team Leader1 person · 1 active',
    'TL Lab1 person · 1 active',
  ]);
  await expect(page.locator('h3')).toHaveText(['Neha Gupta', 'Neha Rao', 'Deepa Shah', 'Kiran Das', 'Asha Verma', 'Vikram Singh', 'Meera Iyer', 'Sunil Mehta', 'Ravi']);
  await expect(page.getByRole('button', { name: /Collapse all|Expand all/ })).toHaveCount(0);
  // Section headings are plain headings, not buttons that fold the section.
  await expect(page.locator('main section[aria-label^="Department "] > h2 button')).toHaveCount(0);
  await expect(card(page, 'Vikram Singh')).toContainText('No tests in this range');
  // Cards show tests only; approvals are in the popup.
  await expect(card(page, 'Vikram Singh')).not.toContainText('Approvals');
  await group.click();
  await expect(page.locator('main section[aria-label^="Department "]')).toHaveCount(0);

  const expected: Record<string, [string, string, string]> = {
    // Standard minutes falling in the range ÷ 405 productive min (1 Nov is a Sunday, so one working day): prep and setup
    // on a test's start day, 30 min monitoring each working day it runs, the rest on its end day.
    // Asha: her THB test (running since October) adds 30 min, her heat shock 102 min; Sunil's tensile test (10 samples)
    // started today and ends tomorrow: 30 + 30 min; Meera's 15 tests are over 100%. Kiran: 3.5 h from the manpower form, no tests.
    'Asha Verma': ['QA Lab', '33%', '1 Active Test'],
    'Sunil Mehta': ['Team Leader', '15%', '1 Active Test'],
    'Meera Iyer': ['REF R&D', '367%', '1 Active Test'],
    Ravi: ['TL Lab', '24%', '0 Active Tests'],
    'Kiran Das': ['QA Lab', '52%', '0 Active Tests'],
    'Vikram Singh': ['QA Lab', '0%', '0 Active Tests'],
  };
  for (const [name, [dept, pct, active]] of Object.entries(expected)) {
    const c = card(page, name);
    await expect(c).toContainText(dept);
    await expect(c).toContainText(pct);
    await expect(c).toContainText(active);
    // The percentage sits in a "Utilization" tile; the old "time with tests running" wording is gone.
    await expect(c).toContainText(`${pct}Utilization`);
  }
  await expect(page.getByText('time with tests running')).toHaveCount(0);
  // LG's colours: more than 80% green, 60–80% yellow, less than 60% red; a legend says so.
  await expect(card(page, 'Meera Iyer').locator('[data-band]')).toHaveAttribute('data-band', 'green');
  await expect(card(page, 'Asha Verma').locator('[data-band]')).toHaveAttribute('data-band', 'red');
  await expect(card(page, 'Kiran Das').locator('[data-band]')).toHaveAttribute('data-band', 'red');
  await expect(card(page, 'Vikram Singh').locator('[data-band]')).toHaveAttribute('data-band', 'none');
  await expect(page.getByLabel('Utilization colours')).toHaveCount(0);
  // Each card shows the last 7 working days (Mon 26 Oct – Mon 2 Nov); it stays when a status row is opened.
  const trend = card(page, 'Asha Verma').getByRole('figure', { name: 'Utilization, last 7 working days' });
  await expect(trend.getByRole('listitem')).toHaveCount(7);
  await expect(trend.getByRole('listitem').last()).toHaveAccessibleName('Mon 2 Nov: 33%');
  await card(page, 'Asha Verma').getByRole('button', { name: 'Expand In Progress' }).click();
  // The whole card scrolls: the trend below the open row is reached by scrolling the card.
  await trend.scrollIntoViewIfNeeded();
  await expect(trend).toBeInViewport();
  await card(page, 'Asha Verma').getByRole('button', { name: 'Collapse In Progress' }).click();
  // No shift / lunch line on the card (it is in the tile's and the test time's tooltip).
  await expect(card(page, 'Sunil Mehta')).not.toContainText('lunch');
  await expect(card(page, 'Sunil Mehta')).toContainText('Test time · 1 test1 h / 6.8 h');
  await expect(
    card(page, 'Sunil Mehta').locator('[title^="1 test with work in this range = 1 h standard time (prep and setup on the start day, monitoring each working day it runs, unloading to upload on the end day; 1 matched to the Time Calculation sheet, 0 not listed there and timed as Zero Hour Test)"]'),
  ).toHaveCount(2);
  // Cards count approvals only; Ravi's plan request is in his popup.
  await expect(card(page, 'Ravi')).not.toContainText('Approvals');
  await expect(card(page, 'Ravi')).not.toContainText('Test plans requested');
  // Kiran's card: the hours from the manpower form as work time, an Other Tasks row (count and hours) that opens to the tasks,
  // and the tooltip that works it out; the 4 h logged yesterday (a Sunday) are not in Today.
  const kiran = card(page, 'Kiran Das');
  await expect(kiran).toContainText('Work time · 2 tasks3.5 h / 6.8 h');
  await expect(kiran.getByRole('button', { name: 'Expand Other Tasks' })).toContainText('Other Tasks3.5 h2');
  await expect(kiran.locator('[title^="0 tests with work in this range = 0 h standard time"][title*="+ 2 other tasks logged in the manpower form = 3.5 h, of 6.8 h productive"]')).toHaveCount(2);
  await kiran.getByRole('button', { name: 'Expand Other Tasks' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(kiran).toContainText('Meetings2 h');
  await expect(kiran).toContainText('Calibration1.5 h');
  await kiran.getByRole('button', { name: 'Collapse Other Tasks' }).click();
  // The last 7 working days (Mon 26 Oct – Mon 2 Nov) skip Sunday, so yesterday's 4 h are on no bar; today shows 52%.
  const kiranTrend = kiran.getByRole('figure', { name: 'Utilization, last 7 working days' });
  await expect(kiranTrend.getByRole('listitem').last()).toHaveAccessibleName('Mon 2 Nov: 52%');
  await expect(kiranTrend.getByRole('listitem').nth(5)).toHaveAccessibleName('Sat 31 Oct: 0%');
  // The row is on every card, so cards line up; an empty one is greyed out.
  await expect(card(page, 'Ravi').getByRole('button', { name: 'Expand Other Tasks' })).toBeDisabled();
  // Only Scheduled, In Progress and Completed are shown (plus the Other Tasks row).
  const meera = card(page, 'Meera Iyer');
  await expect(meera.getByRole('button', { name: /^Expand / })).toHaveCount(4);
  for (const hidden of ['Not Started', 'Downtime', 'Cancelled']) await expect(page.getByText(hidden, { exact: true })).toHaveCount(0);

  // Not lab staff, and phone numbers, never appear.
  await expect(page.getByText('Test Account')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('00000 00000');
  await expect(page.getByRole('status')).toContainText('1 test log has no start date');
  await page.screenshot({ path: 'test-results/01-dashboard.png', fullPage: true });
});

test('Total Manpower counts the whole lab list and, clicked, lists everyone even when Show was narrowing the list', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  const show = page.getByRole('button', { name: /^Show:/ });
  await expect(show).toHaveText('Show:Tests & other tasks');
  await expect(page.locator('h3')).toHaveCount(5);
  await expect(kpi(page, 'Total Manpower')).toHaveText('9');
  await page.getByRole('button', { name: /^Total Manpower/ }).click();
  await expect(show).toHaveText('Show:All manpower');
  await expect(page.locator('h3')).toHaveCount(9);
  await expect(kpi(page, 'Total Manpower')).toHaveText('9');
  await expect(kpi(page, 'Active Manpower')).toHaveText('8');
  // Narrowing again (Show: Approvals) leaves the figures alone.
  await show.click();
  await page.getByRole('checkbox', { name: /^Approvals/ }).check();
  await show.click();
  await expect(page.locator('h3')).toHaveText(['Kiran Das', 'Deepa Shah']);
  await expect(kpi(page, 'Total Manpower')).toHaveText('9');
  await expect(kpi(page, 'Active Manpower')).toHaveText('8');
  await expect(kpi(page, 'Average Utilization')).toHaveText('98%');
});

test('the Unmatched names notice lists each raw value with its test count, never guessing', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await showAllManpower(page);
  const notice = page.getByRole('region', { name: 'Unmatched names' });
  // A small tag; the explanation is its tooltip.
  await expect(notice).toHaveText('5 unmatched names');
  await expect(notice.getByRole('button')).toHaveAttribute('title', /^5 names could not be tied to one person, so 8 items are not on any card/);
  // It sits below the people, not above the summary cards.
  const noticeTop = (await notice.boundingBox())!.y;
  expect(noticeTop).toBeGreaterThan((await page.locator('h3').last().boundingBox())!.y);
  expect(noticeTop).toBeGreaterThan((await page.getByRole('button', { name: /^Total Manpower/ }).boundingBox())!.y);
  // One line by default; the table opens on demand.
  await expect(notice.locator('table')).toHaveCount(0);
  await notice.getByRole('button', { name: /unmatched names/ }).click();
  const rows = await notice.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)));
  expect(rows).toEqual([
    ['Neha', 'test logs', '3', 'matches more than one person'],
    ['Unknown Person', 'test logs', '2', 'matches no one'],
    ['(blank)', 'test logs', '1', 'no inspector entered'],
    ['former.staff@lab.example', 'RTMS', '1', 'matches no one'],
    ['rahulSharma (Rahul Sharma)', 'work form', '1', 'matches no one'],
  ]);
  // A vendor address is not lab staff: neither a card nor unmatched.
  await expect(page.locator('body')).not.toContainText('auditor@vendor.example');
  // Both Nehas have cards (everyone is shown), but the 3 tests typed "Neha" are on neither.
  for (const neha of ['Neha Gupta', 'Neha Rao']) await expect(card(page, neha)).toContainText('No tests in this range');
});

test('Department filter and search by name or email', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await showAllManpower(page);
  await page.getByRole('button', { name: 'All Departments' }).click();
  await page.getByRole('checkbox', { name: 'QA Lab' }).check();
  // Active Manpower is picked from the start; the figures are those of the department.
  const activeCard = page.getByRole('button', { name: /^Active Manpower/ });
  await expect(activeCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('h3')).toHaveText(['Kiran Das', 'Asha Verma']);
  await expect(kpi(page, 'Total Manpower')).toHaveText('3');
  await expect(kpi(page, 'Active Manpower')).toHaveText('2');
  // The cards filter the people below; their figures stay those of the department.
  await page.getByRole('button', { name: /^Total Manpower/ }).click();
  await expect(page.locator('h3')).toHaveText(['Kiran Das', 'Asha Verma', 'Vikram Singh']);
  await activeCard.click();
  await expect(activeCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('h3')).toHaveText(['Kiran Das', 'Asha Verma']);
  await expect(kpi(page, 'Total Manpower')).toHaveText('3');
  // Average Utilization: people with tests or other tasks (Kiran has only other tasks).
  await page.getByRole('button', { name: /^Average Utilization/ }).click();
  await expect(page.locator('h3')).toHaveText(['Kiran Das', 'Asha Verma']);
  await page.getByRole('button', { name: /^Total Manpower/ }).click();
  await expect(page.locator('h3')).toHaveText(['Kiran Das', 'Asha Verma', 'Vikram Singh']);
  await page.getByRole('button', { name: 'QA Lab', exact: true }).click();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.keyboard.press('Escape');

  await page.getByLabel('Search inspectors by name or email').fill('m.iyer@');
  await page.mouse.click(5, 5);
  await expect(page.locator('h3')).toHaveText(['Meera Iyer']);
});

test("clicking a person opens a popup listing their work: a section per status, newest first, show more, chamber links", async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await showAllManpower(page);
  // Expanding a status row on the card doesn't open the board.
  await card(page, 'Meera Iyer').getByRole('button', { name: 'Expand Completed' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, 'Meera Iyer')).toContainText('+9 more in their work list');
  // One row open at a time; every card keeps the same height.
  const meera = card(page, 'Meera Iyer');
  const height = (await meera.boundingBox())!.height;
  await meera.getByRole('button', { name: 'Expand Scheduled' }).click();
  await expect(meera.getByRole('button', { name: 'Expand Completed' })).toBeVisible();
  await expect(meera.getByRole('button', { name: /^Collapse/ })).toHaveCount(1);
  expect((await meera.boundingBox())!.height).toBeCloseTo(height, 0);
  expect((await card(page, 'Asha Verma').boundingBox())!.height).toBeCloseTo(height, 0);
  await meera.getByRole('button', { name: 'Expand Completed' }).click();
  // A completed test links its plan's result report from the card; only tests whose plan has one get a link.
  const cardReport = card(page, 'Meera Iyer').getByRole('link', { name: 'Open the result report for Cycle test 12' });
  await expect(cardReport).toHaveAttribute('href', 'http://10.102.120.46:9000/faclonreports/test-plan-report-LG_REL_TEST_P2.pdf');
  await expect(card(page, 'Meera Iyer').getByRole('link', { name: /^Open the result report/ })).toHaveCount(1);
  // In Progress is yellow, on the card as in the popup.
  await expect(card(page, 'Meera Iyer').getByRole('button', { name: 'Expand In Progress' }).locator('xpath=..').locator('span.bg-yellow-400')).toHaveCount(1);

  // The rest of the card (here its name) opens the popup.
  await card(page, 'Meera Iyer').locator('h3').click();
  const board = page.getByRole('dialog', { name: 'Meera Iyer tasks' });
  await expect(board).toBeVisible();
  await expect(board).toContainText('Contact ID c-meera');
  // Test sections start open (only Waiting for approval starts closed).
  const headers = board.locator('section h3 button');
  await expect(headers).toHaveCount(3);
  for (const h of await headers.all()) await expect(h).toHaveAttribute('aria-expanded', 'true');
  // Each test shows its standard time (no "default" tag, no test type); Meera's test names are not in the Time Calculation sheet.
  // Rows show how long the test runs; no standard time, no Expand/Collapse words on the headers.
  await expect(board.locator('article').first()).toContainText('Duration ');
  await expect(board).not.toContainText('Standard time');
  await expect(board.locator('section h3')).not.toContainText(['Expand', 'Collapse']);
  await expect(board.locator('article').first()).not.toContainText('Reliability');
  // No range / test time / counts chips in the header.
  await expect(board.locator('header')).not.toContainText('productive');
  await expect(board.locator('header')).toContainText('367%Utilization');
  await expect(board.locator('header')).not.toContainText('lunch');
  await expect(board).not.toContainText('time with tests running');
  // Meera only has tests, so only the test-status sections show.
  expect(await board.locator('section').evaluateAll((s) => s.map((e) => e.getAttribute('aria-label')))).toEqual(['Scheduled', 'In Progress', 'Completed']);

  const completed = board.getByRole('region', { name: 'Completed' });
  await expect(completed.locator('article')).toHaveCount(10);
  await expect(completed.locator('article').first()).toContainText('Cycle test 12');
  await page.screenshot({ path: 'test-results/02-board.png' });
  await completed.getByRole('button', { name: 'Show 2 more · 10 of 12' }).click();
  await expect(completed.locator('article')).toHaveCount(12);
  await expect(completed.locator('article').last()).toContainText('Cycle test 01');

  const scheduled = board.getByRole('region', { name: 'Scheduled' });
  await expect(scheduled.locator('article').first()).toContainText('ON-OFF cycle');
  const link = board.getByRole('link', { name: 'Open Chamber 12 in IOsense' }).first();
  await expect(link).toHaveAttribute('href', 'http://10.102.120.46/devices/lg_env_chmbr_tst?devID=LGPLC_A1');
  await expect(link).toHaveAttribute('target', '_blank');

  await board.getByPlaceholder('Search tests, tasks, plans, parts, chambers, plan IDs...').fill('spike');
  await expect(board.locator('article')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(board).toHaveCount(0);
  // The dashboard stays behind the popup; a click outside it or the close button closes it too.
  await card(page, 'Meera Iyer').locator('h3').click();
  await page.mouse.click(5, 450);
  await expect(board).toHaveCount(0);
  await card(page, 'Asha Verma').locator('h3').click();
  await page.getByRole('dialog', { name: 'Asha Verma tasks' }).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('if the bench-test device or an RTMS table fails, a notice names it and the rest still loads', async ({ page }) => {
  await replayIOsense(page, { fail: ['Non_Chamber_Tests', 'Result_Upload'] });
  await openSignedIn(page);
  await showAllManpower(page);
  const status = page.getByRole('status').filter({ hasText: 'could not be loaded' });
  await expect(status).toContainText('Bench tests could not be loaded, so its tests are missing: Internal server error');
  await expect(status).toContainText('RTMS table Result_Upload could not be loaded, so its approvals and uploads are missing');
  // Ravi still has his plan request; Sunil (bench only) and Neha Rao (uploads only) have nothing left, so they
  // show only under Total Manpower.
  await expect(card(page, 'Sunil Mehta')).toHaveCount(0);
  await page.getByRole('button', { name: /^Total Manpower/ }).click();
  await expect(card(page, 'Ravi')).toContainText('No tests in this range');
  await expect(card(page, 'Sunil Mehta')).toContainText('No tests in this range');
  await expect(kpi(page, 'Active Manpower')).toHaveText('6');
  await expect(page.getByRole('region', { name: 'Unmatched names' })).toHaveText('4 unmatched names');
});

test("if the manpower form's table fails, a notice says so and the rest still loads", async ({ page }) => {
  await replayIOsense(page, { fail: ['Manpower_workload'] });
  await openSignedIn(page);
  await expect(page.getByRole('status').filter({ hasText: 'could not be loaded' })).toContainText(
    "The manpower form's table Manpower_workload could not be loaded, so other tasks are missing: Internal server error",
  );
  // Kiran has no other tasks now, so with the opening Show choice (tests or other tasks) they are not listed.
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Asha Verma', 'Ravi', 'Sunil Mehta']);
  await expect(kpi(page, 'Average Utilization')).toHaveText('110%');
});

test("a person's popup lists their other tasks from the manpower form, with the hours and the row's remark, after the tests", async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await card(page, 'Kiran Das').locator('h3').click();
  const board = page.getByRole('dialog', { name: 'Kiran Das tasks' });
  expect(await board.locator('section').evaluateAll((s) => s.map((e) => e.getAttribute('aria-label')))).toEqual(['Other Tasks', 'Approvals given', 'Waiting for approval']);
  await expect(board.locator('header')).toContainText('52%Utilization');
  const other = board.getByRole('region', { name: 'Other Tasks' });
  // Starts open, like the test sections; newest first.
  await expect(other.getByRole('button', { name: /Other Tasks/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(other.locator('article')).toHaveCount(2);
  await expect(other.locator('article').nth(0)).toContainText('Calibration');
  await expect(other.locator('article').nth(0)).toContainText('1.5 h');
  await expect(other.locator('article').nth(0)).toContainText('2 Nov, 11:00');
  await expect(other.locator('article').nth(0)).toContainText('Daily log');
  await expect(other.locator('article').nth(1)).toContainText('Meetings');
  await expect(other.locator('article').nth(1)).toContainText('2 h');
  // Yesterday's entry is outside Today; the test row never shows.
  await expect(board).not.toContainText('Stock check');
  await expect(board).not.toContainText('TEST ENTRY');
  await page.screenshot({ path: 'test-results/04-other-tasks-popup.png' });
  await board.getByPlaceholder('Search tests, tasks, plans, parts, chambers, plan IDs...').fill('calib');
  await expect(board.locator('article')).toHaveCount(1);
});

test('people outside the chambers: approvals waiting on them, approvals given and uploads, on cards and in their popup', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await showAllManpower(page);
  const deepa = card(page, 'Deepa Shah');
  await expect(deepa).toContainText('HOD');
  await expect(deepa).toContainText('No tests in this range');
  // Cards show tests only: approvals and uploads are listed in the popup ("View all").
  await expect(deepa).not.toContainText('Waiting for their approval');
  await expect(deepa).not.toContainText('Test plans approved');
  await expect(deepa).toContainText('View all →');
  await expect(deepa).not.toContainText('other item');
  await expect(card(page, 'Kiran Das')).not.toContainText('Waiting for their approval');

  await deepa.click();
  const board = page.getByRole('dialog', { name: 'Deepa Shah tasks' });
  // Only the sections Deepa has anything in: the approvals she gave, then (last) what waits on her.
  expect(await board.locator('section').evaluateAll((s) => s.map((e) => e.getAttribute('aria-label')))).toEqual(['Approvals given', 'Waiting for approval']);
  const waiting = board.getByRole('region', { name: 'Waiting for approval' });
  // RTMS sections start collapsed; a header expands and collapses its section.
  const waitingHeader = waiting.getByRole('button', { name: /Waiting for approval/ });
  await expect(waitingHeader).toHaveAttribute('aria-expanded', 'false');
  await expect(waiting.locator('article')).toHaveCount(0);
  await waitingHeader.click();
  await expect(waitingHeader).toHaveAttribute('aria-expanded', 'true');
  // Approvals given starts closed too (only test-status sections start open).
  const givenHeader = board.getByRole('region', { name: 'Approvals given' }).getByRole('button', { name: /Approvals given/ });
  await expect(givenHeader).toHaveAttribute('aria-expanded', 'false');
  await givenHeader.click();
  // Oldest first: the report has waited since 08:00, the plan since Lab PIC approved it at 10:00.
  await expect(waiting.locator('article')).toHaveCount(2);
  await expect(waiting.locator('article').nth(0)).toContainText('Compressor endurance plan');
  await expect(waiting.locator('article').nth(0)).toContainText('Result report');
  await expect(waiting.locator('article').nth(0)).toContainText('Stage: HOD');
  await expect(waiting.locator('article').nth(1)).toContainText('Door gasket reliability plan');
  await expect(waiting.locator('article').nth(1)).toContainText('Stage: Product Incharge');
  // The report opens its PDF (Result_Plan D2); the plan, with no file link, opens its page from planPageUrl.
  await expect(waiting.getByRole('link', { name: 'Open the report Compressor endurance plan' })).toHaveAttribute(
    'href',
    'http://10.102.120.46:9000/faclonreports/test-plan-report-LG_REL_TEST_P2.pdf',
  );
  await expect(waiting.getByRole('link', { name: 'Open the plan Door gasket reliability plan' })).toHaveAttribute(
    'href',
    'http://rtms.example/plans?planId=LG_REL_TEST_P1',
  );
  await waitingHeader.click();
  await expect(waitingHeader).toHaveAttribute('aria-expanded', 'false');
  await expect(waiting.locator('article')).toHaveCount(0);
  await waitingHeader.click();
  await expect(waiting.locator('article')).toHaveCount(2);
  const given = board.getByRole('region', { name: 'Approvals given' });
  await expect(given.locator('article')).toHaveCount(1); // the QA HOD approval 3 days ago is outside Today
  await expect(given).toContainText('LG_REL_TEST_P3');
  await expect(given).toContainText('R&D TL');
  await page.screenshot({ path: 'test-results/03-approver-popup.png' });
  await board.getByPlaceholder('Search tests, tasks, plans, parts, chambers, plan IDs...').fill('door');
  await expect(board.locator('article')).toHaveCount(1);
});

test('the date range picker opens on screen; a preset, typed dates and times change the range that is loaded', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  await openSignedIn(page);
  const lastWindow = () => {
    const c = calls.filter((x) => x.path.includes('/LGEC/testLogs/')).at(-1)?.body as { startTime: string; endTime: string } | undefined;
    return c && { startTime: c.startTime, endTime: c.endTime };
  };

  await page.getByRole('button', { name: /Today\s*02 Nov 2026 - 02 Nov 2026/ }).click();
  const apply = page.getByRole('button', { name: 'Apply' });
  // It used to open far above the top of the page.
  await expect(apply).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Yesterday', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Yesterday', exact: true }).click();
  await apply.click();
  await expect(page.getByRole('button', { name: /Yesterday\s*01 Nov 2026 - 01 Nov 2026/ })).toBeVisible();
  // Loaded from 13 days before the range's end (for the trend) to its end.
  await expect.poll(lastWindow).toEqual({ startTime: '2026-10-18T18:30:00.000Z', endTime: '2026-11-01T18:29:59.999Z' });

  // Typing keeps each character (it used to reformat on every key) and applies on leaving the box or Enter.
  await page.getByRole('button', { name: /Yesterday\s*01 Nov/ }).click();
  const startDate = page.getByLabel('Start Date');
  await startDate.fill('');
  await startDate.pressSequentially('28/10/2026');
  await expect(startDate).toHaveValue('28/10/2026');
  await startDate.press('Tab');
  const startTime = page.getByLabel('Start Time');
  await startTime.fill('');
  await startTime.pressSequentially('09:30');
  await expect(startTime).toHaveValue('09:30');
  await startTime.press('Enter');
  // Text that isn't a time goes back to the current value.
  const endTime = page.getByLabel('End Time');
  await endTime.fill('25:99');
  await endTime.press('Tab');
  await expect(endTime).toHaveValue('23:59');
  await apply.click();
  await expect(page.getByRole('button', { name: /Custom\s*28 Oct 2026 - 01 Nov 2026/ })).toBeVisible();
  // 28 Oct 09:30 is inside the trend's 14 days, so the load starts at the trend's start.
  await expect.poll(lastWindow).toEqual({ startTime: '2026-10-18T18:30:00.000Z', endTime: '2026-11-01T18:29:59.999Z' });
});

test('an expired session says so; a new token in the address signs in again; there is no Sign out', async ({ page }) => {
  const iosense = await replayIOsense(page);
  await openSignedIn(page);
  iosense.expire();
  await page.getByRole('button', { name: 'Refresh' }).click();
  const notice = page.getByRole('status', { name: 'Not signed in' });
  await expect(notice).toContainText(/session has expired or was rejected/);

  await replayIOsense(page);
  await page.goto(`/?token=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  // Sessions come from IOsense's SSO link and end when the tab closes, so the header offers no Sign out.
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
});

test("the popup's test rows show how long each test runs", async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await card(page, 'Sunil Mehta').locator('h3').click();
  const board = page.getByRole('dialog', { name: 'Sunil Mehta tasks' });
  await expect(board.locator('article')).toContainText('Duration 24 h');
});

test('with few people on a smaller, dark-themed screen, the page backdrop still fills the window (no black below)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1285, height: 720 }); // fit-to-width zooms the page to about 0.67
  await replayIOsense(page);
  await openSignedIn(page);
  await page.getByLabel('Search inspectors by name or email').fill('m.iyer@');
  await page.mouse.click(5, 5);
  await expect(page.locator('h3')).toHaveText(['Meera Iyer']);
  // The page is shorter than the window; html and body carry the dashboard's slate-100, not the dark-mode black.
  const colours = await page.evaluate(() => [document.documentElement, document.body].map((e) => getComputedStyle(e).backgroundColor));
  expect(colours).toEqual(['rgb(241, 245, 249)', 'rgb(241, 245, 249)']);
  expect(await page.evaluate(() => document.documentElement.style.zoom)).not.toBe('');
});
