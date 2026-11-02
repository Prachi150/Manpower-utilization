import { test, expect, type Page } from '@playwright/test';
import { atFixedNow, GOOD_SSO, openSignedIn, replayIOsense, useTestConfig } from './replay';

/*
 * Expected for Today (2 Nov 2026, IST), from fixtures/iosense.ts:
 *   Asha Verma   QA Lab       100%  (a THB test runs all day)          1 running, 1 completed
 *   Sunil Mehta  Team Leader   65%  (15.5 h of 24; jobTitle fallback)   1 running
 *   Meera Iyer   REF R&D       42%  (10 h: 12 × 15 min + 4 h + 2 h + 1 h) 2 scheduled, 1 running, 12 completed
 *   Ravi         TL Lab        17%  (4 h)                               1 scheduled
 *   Kiran Das    QA Lab         0%  idle, counted because QA Lab is an inspector department
 *   Unmatched: Neha (3, two people), Unknown Person (2), blank (1). Average over the 4 active: 56%.
 */

const card = (page: Page, name: string) => page.getByRole('button', { name: `Open ${name}'s task board` });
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
  await expect(notice).toContainText('#sso=<SSO token>');
  await expect(page.locator('input')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/00-not-signed-in.png' });

  // Only the #fragment changes, so the browser doesn't reload: the open page picks the token up.
  await page.goto('/#sso=wrong');
  await expect(notice).toContainText('SSO token was not accepted: Invalid SSO token');
  expect(page.url()).not.toContain('sso=');
  await page.goto(`/#sso=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  await expect(page.getByText('IOsense live')).toBeVisible();
  expect(page.url()).not.toContain('sso=');

  const logs = calls.filter((c) => c.path.includes('/LGEC/testLogs/'));
  expect(new Set(logs.map((c) => (c.body as { devID: string }).devID)).size).toBe(13);
  expect(logs[0].body).toEqual({ startTime: '2026-11-01T18:30:00.000Z', endTime: '2026-11-02T18:29:59.999Z', devID: expect.any(String), search: {} });
  expect(calls.some((c) => c.method === 'GET' && c.path === '/api/account/contact')).toBe(true);
  expect(calls.some((c) => c.method === 'GET' && c.path === '/api/account/contact/customColumns')).toBe(true);
  expect(calls.filter((c) => /update|delete|save|create/i.test(c.path))).toEqual([]);
});

test('a #sso= link signs in on open and removes the token from the address bar', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  await openSignedIn(page);
  expect(page.url()).not.toContain('sso=');
  expect(calls.filter((c) => c.path.startsWith('/api/retrieve-sso-token/'))).toHaveLength(1);
});

test('?sso= in the query works too, and is removed from the address bar', async ({ page }) => {
  await replayIOsense(page);
  await page.goto(`/?sso=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  expect(page.url()).not.toContain('sso=');
});

test('cards, summary figures and departments follow the agreed definitions', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);

  await expect(kpi(page, 'Total Inspectors')).toHaveText('5');
  await expect(kpi(page, 'Active Inspectors')).toHaveText('4');
  await expect(kpi(page, 'Average Utilization')).toHaveText('56%');

  const names = await page.locator('h3').allTextContents();
  expect(names).toEqual(['Asha Verma', 'Sunil Mehta', 'Meera Iyer', 'Ravi', 'Kiran Das']);
  const expected: Record<string, [string, string, string]> = {
    'Asha Verma': ['QA Lab', '100%', '1 Active Test'],
    'Sunil Mehta': ['Team Leader', '65%', '1 Active Test'],
    'Meera Iyer': ['REF R&D', '42%', '1 Active Test'],
    Ravi: ['TL Lab', '17%', '0 Active Tests'],
    'Kiran Das': ['QA Lab', '0%', '0 Active Tests'],
  };
  for (const [name, [dept, pct, active]] of Object.entries(expected)) {
    const c = card(page, name);
    await expect(c).toContainText(dept);
    await expect(c).toContainText(pct);
    await expect(c).toContainText(active);
    await expect(c).toContainText('time with tests running');
  }
  await expect(card(page, 'Sunil Mehta')).toContainText('15.5 h / 24 h');
  {
  }
  // Only Scheduled, In Progress and Completed are shown.
  const meera = card(page, 'Meera Iyer');
  await expect(meera.getByRole('button', { name: /^Expand / })).toHaveCount(3);
  for (const hidden of ['Not Started', 'Downtime', 'Cancelled']) await expect(page.getByText(hidden, { exact: true })).toHaveCount(0);

  // Not lab staff, and phone numbers, never appear.
  await expect(page.getByText('Test Account')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('00000 00000');
  await expect(page.getByRole('status')).toContainText('1 test log has no start date');
  await page.screenshot({ path: 'test-results/01-dashboard.png', fullPage: true });
});

test('the Unmatched names notice lists each raw value with its test count, never guessing', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  const notice = page.getByRole('region', { name: 'Unmatched names' });
  await expect(notice).toContainText('3 inspector names in the test logs could not be tied to one person, so 6 tests are not on any card');
  const rows = await notice.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)));
  expect(rows).toEqual([
    ['Neha', '3', 'matches more than one person'],
    ['Unknown Person', '2', 'matches no one'],
    ['(blank)', '1', 'no inspector entered'],
  ]);
  await expect(page.getByRole('heading', { name: /Neha/ })).toHaveCount(0);
});

test('Department filter and search by name or email', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await page.getByRole('button', { name: 'All Departments' }).click();
  await page.getByLabel('QA Lab').check();
  await expect(page.locator('h3')).toHaveText(['Asha Verma', 'Kiran Das']);
  await expect(kpi(page, 'Total Inspectors')).toHaveText('2');
  await expect(kpi(page, 'Active Inspectors')).toHaveText('1');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.keyboard.press('Escape');

  await page.getByLabel('Search inspectors by name or email').fill('m.iyer@');
  await page.mouse.click(5, 5);
  await expect(page.locator('h3')).toHaveText(['Meera Iyer']);
});

test("an inspector's task board: status columns, newest first, show more, and chamber links", async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  // Expanding a status row on the card doesn't open the board.
  await card(page, 'Meera Iyer').getByRole('button', { name: 'Expand Completed' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, 'Meera Iyer')).toContainText('+7 more on the task board');

  await card(page, 'Meera Iyer').click();
  const board = page.getByRole('dialog', { name: 'Meera Iyer tasks' });
  await expect(board).toBeVisible();
  await expect(board).toContainText('Contact ID c-meera');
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

  await board.getByPlaceholder('Search tests, parts, chambers, plan IDs...').fill('spike');
  await expect(board.locator('article')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(board).toHaveCount(0);
});

test('if the bench-test device fails, a notice names it and the rest still loads', async ({ page }) => {
  await replayIOsense(page, { fail: ['Non_Chamber_Tests'] });
  await openSignedIn(page);
  await expect(page.getByRole('status')).toContainText('Bench tests could not be loaded, so its tests are missing: Internal server error');
  await expect(page.locator('h3')).toHaveText(['Asha Verma', 'Meera Iyer', 'Kiran Das']);
  await expect(kpi(page, 'Active Inspectors')).toHaveText('2');
});

test('an expired session says so; a new token in the address signs in again; Sign out clears the session', async ({ page }) => {
  const iosense = await replayIOsense(page);
  await openSignedIn(page);
  iosense.expire();
  await page.getByRole('button', { name: 'Refresh' }).click();
  const notice = page.getByRole('status', { name: 'Not signed in' });
  await expect(notice).toContainText(/session has expired or was rejected/);

  await replayIOsense(page);
  await page.goto(`/#sso=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(notice).toContainText('You signed out.');
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});
