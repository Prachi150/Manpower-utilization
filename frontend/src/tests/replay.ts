import { expect, type Page, type Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLUMNS, CONTACTS, NOW, tableRowsPage, testLogsPage } from './fixtures/iosense';

/**
 * Stand-in for LG's IOsense API, which cannot be reached from here (adapted from the Chamber
 * Utilisation dashboard). It follows the recorded contract: SSO exchange, paged LGEC/testLogs,
 * contacts and their custom columns, RTMS tables (getRows3), open CORS, and the "Invalid Authorization Bearer" reply
 * (HTTP 200) for an expired session. It answers with the made-up data in fixtures/iosense.ts.
 */
export const API = 'http://10.102.120.46:3002';
export const SESSION = 'eyJ.fake.session';
export const GOOD_SSO = 'good-sso';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE' };

export interface ReplayCall {
  method: string;
  path: string;
  body: unknown;
}

/** `fail`: device or RTMS table IDs that answer with HTTP 500. */
export async function replayIOsense(page: Page, opts: { fail?: string[] } = {}) {
  const calls: ReplayCall[] = [];
  let expired = false;
  await page.route(`${API}/**`, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    const body = req.postData() ? req.postDataJSON() : null;
    calls.push({ method: req.method(), path, body });
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(json) });

    const sso = path.match(/^\/api\/retrieve-sso-token\/(.+)$/);
    if (sso) {
      if (req.headers()['organisation'] !== 'http://10.102.120.46') return reply({ success: false, errors: ['organisation header missing'] });
      return sso[1] === GOOD_SSO ? reply({ success: true, token: `Bearer ${SESSION}` }) : reply({ success: false, errors: ['Invalid SSO token'] });
    }
    if (req.headers()['authorization'] !== `Bearer ${SESSION}` || expired) {
      return reply({ success: false, errors: ['Invalid Authorization Bearer! please login again'] });
    }
    if (req.method() === 'GET' && path === '/api/account/contact') return reply({ success: true, data: CONTACTS });
    if (req.method() === 'GET' && path === '/api/account/contact/customColumns') return reply({ success: true, data: COLUMNS });
    const logs = path.match(/^\/api\/account\/LGEC\/testLogs\/(\d+)\/(\d+)$/);
    if (logs && req.method() === 'PUT') {
      const b = body as { devID: string; startTime: string; endTime: string };
      if (opts.fail?.includes(b.devID)) return reply({ success: false, errors: ['Internal server error'] }, 500);
      return reply({ success: true, data: testLogsPage(b, Number(logs[1]), Number(logs[2])) });
    }
    if (path === '/api/account/table/getRows3' && req.method() === 'PUT') {
      const b = body as { devID: string; page: number; limit: number };
      if (opts.fail?.includes(b.devID)) return reply({ success: false, errors: ['Internal server error'] }, 500);
      return reply({ success: true, data: tableRowsPage(b) });
    }
    return route.fulfill({ status: 404, headers: cors, body: '{}' });
  });
  return {
    calls,
    /** From now on every call is rejected as an expired session. */
    expire: () => {
      expired = true;
    },
  };
}

/**
 * The shipped dashboard-config.json, with the made-up people's domain, QA Lab counted as an
 * inspector department and a made-up plan page, so the tests exercise the real settings file.
 */
export async function useTestConfig(page: Page) {
  const shipped = JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'dashboard-config.json'), 'utf8'));
  shipped.people.includeEmailDomains = ['lab.example'];
  shipped.people.inspectorDepartments = ['QA Lab'];
  shipped.planPageUrl = 'http://rtms.example/plans?planId={planId}';
  await page.route('**/dashboard-config.json', (route) => route.fulfill({ json: shipped }));
}

/** Fixes the browser clock at the fixtures' "now" (timers keep running). */
export const atFixedNow = (page: Page) => page.clock.setFixedTime(new Date(NOW));

/** Opens the dashboard signed in through a `?token=` link. It opens on people with assigned tests (Asha first here). */
export async function openSignedIn(page: Page) {
  await page.goto(`/?token=${GOOD_SSO}`);
  await expect(page.getByRole('heading', { name: 'Asha Verma' })).toBeVisible();
}

/** Ticks nothing under "Show", so all manpower is listed, not only people with assigned tests. */
export async function showAllManpower(page: Page) {
  const show = page.getByRole('button', { name: /^Show:/ });
  await show.click();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await show.click();
  await expect(show).toHaveText(/All manpower/);
}
