import { test, expect, type Page } from '@playwright/test';
import { GOOD_SSO, SESSION, atFixedNow, openSignedIn, replayIOsense, useTestConfig } from './replay';

/*
 * The Settings page (/settings): its values are kept in the signed-in user's IOsense UserConfig
 * (iosense.md §2.5). The dashboard does not read them yet.
 */

const ID_NEW = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST' };

interface Call {
  method: string;
  organisation?: string;
  path: string;
  body: { configType?: string; title?: string; config?: Record<string, unknown> } | null;
}

/**
 * UserConfig on top of the replayed IOsense, with the SDK's contract: GET processFlow/byType answers
 * "No config found" (HTTP 200) when nothing is saved, POST userConfig creates, PUT userConfig/:id
 * updates. Registered after replayIOsense, so it answers these paths first.
 */
async function replayUserConfig(page: Page, saved?: { id: string; config: unknown }) {
  const calls: Call[] = [];
  let record: Record<string, unknown> | null = saved
    ? { _id: saved.id, configType: 'manpowerDashboardSettings', config: saved.config, updatedAt: '2026-11-01T05:00:00.000Z' }
    : null;
  await page.route(/\/api\/account\/(userConfig|processFlow)\b/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
    if (req.headers()['authorization'] !== `Bearer ${SESSION}`) return reply({ success: false, errors: ['Invalid Authorization Bearer! please login again'] });
    const path = new URL(req.url()).pathname;
    const body = req.postData() ? req.postDataJSON() : null;
    calls.push({ method: req.method(), path, body, organisation: req.headers()['organisation'] });
    if (req.method() === 'GET' && path === '/api/account/processFlow/byType/manpowerDashboardSettings')
      return reply(record ? { success: true, data: record } : { success: false, errors: 'No config found' });
    const put = path.match(/^\/api\/account\/userConfig\/([0-9a-f]{24})$/);
    if ((req.method() === 'POST' && path === '/api/account/userConfig') || (req.method() === 'PUT' && put)) {
      record = { ...body, _id: put?.[1] ?? ID_NEW, updatedAt: '2026-11-02T06:30:00.000Z' };
      return reply({ success: true, data: record });
    }
    return route.fulfill({ status: 404, headers: cors, body: '{}' });
  });
  return { calls };
}

test.beforeEach(async ({ page }) => {
  await atFixedNow(page);
  await useTestConfig(page);
});

test('with nothing saved, the page shows the dashboard values; edits are checked, then saved to UserConfig (POST, then PUT)', async ({ page }) => {
  await replayIOsense(page);
  const uc = await replayUserConfig(page);
  await page.goto(`/settings?token=${GOOD_SSO}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard settings');
  await expect(page.getByLabel('Save status')).toHaveText('Not saved yet: showing the values the dashboard uses today.');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();

  // Shift: 09:00–17:00 less 75 min of lunch, tea and meeting = 405 productive minutes.
  await expect(page.getByLabel('Shift start')).toHaveValue('09:00');
  await expect(page.getByLabel('Shift end')).toHaveValue('17:00');
  await expect(page.getByLabel('Productive time per day')).toHaveText('405 min · 6 h 45 min');
  await page.getByLabel('Shift end').fill('17:30');
  await page.getByLabel('Break 1 minutes').fill('60');
  await page.getByRole('button', { name: '+ Add break' }).click();
  await expect(page.getByRole('alert', { name: 'Fix before saving' })).toContainText('Every break needs a name.');
  await expect(save).toBeDisabled();
  await page.getByLabel('Break 2 name').fill('Tea');
  await expect(page.getByLabel('Shift length')).toHaveText('8 h 30 min');
  await expect(page.getByLabel('Productive time per day')).toHaveText('435 min · 7 h 15 min');
  const saturday = page.getByRole('group', { name: 'Working days' }).getByRole('button', { name: 'Sat' });
  await expect(saturday).toHaveAttribute('aria-pressed', 'true');
  await saturday.click();
  await expect(saturday).toHaveAttribute('aria-pressed', 'false');

  // Colours and the Time Calculation sheet.
  await page.getByLabel('Green above (%)').fill('85');
  await expect(page.getByLabel('UV Test total')).toHaveText('102');
  await page.getByLabel('UV Test Sample prep').fill('12');
  await expect(page.getByLabel('UV Test total')).toHaveText('104');
  // The default is its own entry, first in the table; Zero Hour Test is an ordinary row.
  await expect(page.getByLabel('Default test')).toHaveCount(0);
  await expect(page.getByLabel('Default total')).toHaveText('99');
  // The 24 tests scroll inside their own box, with the headings kept in view (like the People list).
  const times = page.getByLabel('Standard times, scrollable');
  expect(await times.evaluate((e) => e.scrollHeight > e.clientHeight + 100)).toBe(true);
  const firstRow = times.getByRole('row').nth(1);
  await expect(firstRow).toHaveAccessibleName('Default for tests not listed');
  await expect(firstRow).toContainText('Other tests');
  await expect(firstRow.getByText('Default', { exact: true })).toBeVisible();
  await expect(firstRow.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  await expect(times.getByRole('button', { name: /^Move / })).toHaveCount(0);
  await expect(times.getByRole('columnheader', { name: 'Order' })).toHaveCount(0);
  await page.getByLabel('Default Sample prep').fill('8');
  await expect(page.getByLabel('Default total')).toHaveText('100');
  await times.scrollIntoViewIfNeeded();
  await times.evaluate((e) => e.scrollTo({ top: e.scrollHeight }));
  await expect(page.getByLabel('Test 24 name')).toHaveValue('Zero Hour Test');
  await expect(page.getByLabel('Test 24 name')).toBeInViewport();
  await expect(page.getByLabel('Zero Hour Test total')).toHaveText('99');
  await expect(firstRow).not.toBeInViewport();
  await expect(times.getByRole('columnheader', { name: 'Monitoring' })).toBeInViewport();
  await expect(page.getByText('24 tests + default')).toBeVisible();

  // People: only the ticked ones; the vendor account is not in the lab list.
  await page.getByRole('radio', { name: /Only the people I pick/ }).check();
  await expect(page.getByRole('alert', { name: 'Fix before saving' })).toContainText('Select at least one person, or show everyone.');
  await expect(page.getByRole('checkbox', { name: 'Test Account' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Asha Verma' }).check();
  await page.getByLabel('Search people').fill('m.iyer@');
  await page.getByRole('checkbox', { name: 'Meera Iyer' }).check();
  await expect(page.getByLabel('People shown', { exact: true })).toHaveText('2 selected');

  // The manpower form's dropdown: the 7 values from dashboard-config.json, each tied by name (none of LG's names are in the
  // made-up contact list, so each says so); a contact can be picked, a value added or removed.
  await expect(page.getByLabel('Form people', { exact: true })).toHaveText('7 on the form');
  const form = page.getByRole('table', { name: 'Manpower form people' });
  await expect(form.getByRole('row', { name: /^Form person \d/ })).toHaveCount(7);
  await expect(page.getByLabel('Form person 1 value')).toHaveValue('yadwinderSingh');
  await expect(page.getByLabel('Form person 1 name')).toHaveValue('Yadwinder Singh');
  await expect(page.getByLabel('Form person 1 contact')).toHaveValue('');
  await expect(page.getByLabel('Form person 1 tied to')).toHaveText('No contact has this name: pick one');
  await page.getByLabel('Form person 1 contact').selectOption('c-kiran');
  await expect(page.getByLabel('Form person 1 tied to')).toHaveText('Kiran Das (picked)');
  await page.getByRole('button', { name: '+ Add form value' }).click();
  await expect(page.getByRole('alert', { name: 'Fix before saving' })).toContainText('Every manpower form row needs the value the form stores.');
  await page.getByLabel('Form person 8 value').fill('kiranDas');
  await expect(page.getByLabel('Form person 8 name')).toHaveAttribute('placeholder', 'Kiran Das');
  await expect(page.getByLabel('Form person 8 tied to')).toHaveText('Kiran Das (by name)');
  await page.getByLabel('Form person 8 name').fill('Neha');
  await expect(page.getByLabel('Form person 8 tied to')).toHaveText('Two or more people have this name: pick one');
  await page.getByLabel('Form person 8 name').fill('Meera');
  await expect(page.getByLabel('Form person 8 tied to')).toHaveText('Meera Iyer (by name)');
  await page.getByRole('button', { name: 'Remove form person 7' }).click();
  await expect(page.getByLabel('Form people', { exact: true })).toHaveText('7 on the form');
  await expect(page.getByLabel('Form person 7 value')).toHaveValue('kiranDas');

  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved to your IOsense user config.' })).toBeVisible();
  await expect(page.getByLabel('Save status')).toContainText('last saved 2 Nov');
  await expect(page.getByText('Unsaved changes')).toHaveCount(0);
  await expect(save).toBeDisabled();

  const writes = uc.calls.filter((c) => c.method !== 'GET');
  expect(writes.map((c) => [c.method, c.path])).toEqual([['POST', '/api/account/userConfig']]);
  const body = writes[0].body!;
  expect(body.configType).toBe('manpowerDashboardSettings');
  expect(body.title).toBe('Manpower Utilization dashboard settings');
  const config = body.config as {
    shift: unknown;
    utilization: { bands: unknown; standardTimes: { test: string; steps: { preparation: number } }[] };
    people: unknown;
  };
  expect(config.shift).toEqual({
    start: '09:00',
    end: '17:30',
    breaks: [
      { label: 'Lunch, tea and morning meeting', minutes: 60 },
      { label: 'Tea', minutes: 15 },
    ],
    workingDays: [1, 2, 3, 4, 5],
  });
  expect(config.utilization.bands).toEqual({ green: 85, yellow: 60 });
  expect(config.utilization.standardTimes.find((r) => r.test === 'UV Test')!.steps.preparation).toBe(12);
  expect((config.utilization as unknown as { defaultSteps: { preparation: number } }).defaultSteps.preparation).toBe(8);
  expect(config.utilization.standardTimes.some((r) => r.test === 'Zero Hour Test')).toBe(true);
  expect(config.people).toEqual({ mode: 'selected', contactIds: ['c-asha', 'c-meera'] });
  const formPeople = (body.config as { otherWork: { people: unknown[] } }).otherWork.people;
  expect(formPeople).toHaveLength(7);
  expect(formPeople[0]).toEqual({ value: 'yadwinderSingh', label: 'Yadwinder Singh', contactId: 'c-kiran' });
  expect(formPeople[6]).toEqual({ value: 'kiranDas', label: 'Meera', contactId: '' });

  // A second save updates the same record.
  await page.getByLabel('Yellow from (%)').fill('55');
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved to your IOsense user config.' })).toBeVisible();
  expect(uc.calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.path])).toEqual([
    ['POST', '/api/account/userConfig'],
    ['PUT', `/api/account/userConfig/${ID_NEW}`],
  ]);
});

test('saved settings load into the form; changes can be discarded or reset to the defaults', async ({ page }) => {
  await replayIOsense(page);
  await replayUserConfig(page, {
    id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    config: {
      version: 1,
      shift: { start: '21:00', end: '05:00', breaks: [{ label: 'Lunch', minutes: 30 }], workingDays: [1, 2, 3, 4, 5] },
      people: { mode: 'selected', contactIds: ['c-kiran', 'c-gone'] },
    },
  });
  await page.goto(`/settings?token=${GOOD_SSO}`);
  await expect(page.getByLabel('Save status')).toContainText('Saved in your IOsense user config · last saved 1 Nov');
  await expect(page.getByLabel('Shift start')).toHaveValue('21:00');
  await expect(page.getByLabel('Shift length')).toHaveText('8 h · ends the next day');
  await expect(page.getByLabel('Productive time per day')).toHaveText('450 min · 7 h 30 min');
  await expect(page.getByRole('checkbox', { name: 'Kiran Das' })).toBeChecked();
  await expect(page.getByText('1 saved person is no longer in the contact list.')).toBeVisible();
  // Values the record did not hold come from the defaults.
  await expect(page.getByLabel('UV Test total')).toHaveText('102');

  await page.getByLabel('Shift start').fill('20:00');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByLabel('Shift start')).toHaveValue('21:00');
  await expect(page.getByText('Unsaved changes')).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect(page.getByLabel('Shift start')).toHaveValue('09:00');
  await expect(page.getByRole('radio', { name: /Everyone in the lab list/ })).toBeChecked();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
});

test('without a token the Settings page asks for one', async ({ page }) => {
  await replayIOsense(page);
  await page.goto('/settings');
  await expect(page.getByRole('status', { name: 'Not signed in' })).toBeVisible();
});

test('the dashboard reads its settings from UserConfig (organisation http://10.102.120.46) and applies them', async ({ page }) => {
  await replayIOsense(page);
  const uc = await replayUserConfig(page, {
    id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    config: {
      version: 1,
      utilization: { bands: { green: 20, yellow: 10 } },
      people: { mode: 'selected', contactIds: ['c-asha', 'c-meera', 'c-vikram'] },
      // The form value "rahulSharma" (no such contact) is tied to Vikram here, so its 3 h today are his.
      otherWork: { people: [{ value: 'rahulSharma', label: 'Rahul Sharma', contactId: 'c-vikram' }] },
    },
  });
  await page.goto(`/?token=${GOOD_SSO}`);
  // Only the picked people; Asha's 33% is green with the saved limits (green above 20%). Vikram: 3 h of 405 min = 44%.
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Vikram Singh', 'Asha Verma']);
  await expect(page.getByRole('button', { name: "Open Asha Verma's work list" }).locator('[data-band]')).toHaveAttribute('data-band', 'green');
  const vikram = page.getByRole('button', { name: "Open Vikram Singh's work list" });
  await expect(vikram).toContainText('44%');
  await expect(vikram).toContainText('Work time · 1 task3 h / 6.8 h');
  // The saved map replaces the config file's; "rahulSharma" is no longer unmatched (Kiran's "kiranDas" entries still match by name).
  await expect(page.getByRole('region', { name: 'Unmatched names' })).toHaveText('4 unmatched names');
  // Total Manpower is the people picked in Settings (not everyone, not only the active ones), and says so.
  const total = page.getByRole('button', { name: /^Total Manpower/ });
  await expect(page.locator('p', { hasText: /^Total Manpower$/ }).locator('xpath=following-sibling::p[1]')).toHaveText('3');
  await expect(total).toHaveAccessibleDescription(/^3 people picked in Settings, of 9 in the lab list/);
  // A read only, with the organisation header; the dashboard never writes.
  expect(uc.calls.map((c) => [c.method, c.path, c.organisation])).toEqual([['GET', '/api/account/processFlow/byType/manpowerDashboardSettings', 'http://10.102.120.46']]);
});

test('with nothing saved, or UserConfig unreachable, dashboard-config.json applies; there is no status dot', async ({ page }) => {
  await replayIOsense(page);
  await replayUserConfig(page);
  await openSignedIn(page);
  await expect(page.locator('h3')).toHaveText(['Meera Iyer', 'Kiran Das', 'Asha Verma', 'Ravi', 'Sunil Mehta']);

  const page2 = await page.context().newPage();
  await atFixedNow(page2);
  await useTestConfig(page2);
  await replayIOsense(page2); // answers UserConfig with HTTP 404
  await openSignedIn(page2);
  await expect(page2.locator('h3')).toHaveText(['Meera Iyer', 'Kiran Das', 'Asha Verma', 'Ravi', 'Sunil Mehta']);
  await expect(page2.getByRole('img', { name: /User config/ })).toHaveCount(0);
});

test("the dashboard's Settings link opens the page, still signed in; its back link returns to the dashboard", async ({ page }) => {
  await replayIOsense(page);
  await replayUserConfig(page);
  await openSignedIn(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard settings');
  await expect(page.getByLabel('Shift start')).toHaveValue('09:00');
  await page.getByRole('link', { name: '← Manpower Utilization' }).click();
  await expect(page.getByRole('heading', { name: 'Asha Verma' })).toBeVisible();
});
