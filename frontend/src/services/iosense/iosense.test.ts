import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthRequiredError } from '@/auth/session';
import { parseConfig, DEFAULT_CONFIG } from '@/lib/runtimeConfig';
import { fetchTestLogs } from './testLogs';
import { fetchTableRows } from './tables';
import { departmentKey, toContactRecords } from './contacts';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  store.set('manpowerVisibility.iosense.session', 'eyJ.fake.session');
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('fetchTestLogs', () => {
  it('reads page 1, then every remaining page, with IOsense headers', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
      const page = Number(url.match(/testLogs\/(\d+)\/100$/)![1]);
      const rows = Array.from({ length: page < 3 ? 100 : 37 }, (_, i) => ({ _id: `${page}-${i}`, devID: 'LGPLC_A1' }));
      return json({ success: true, data: { totalCount: 237, data: rows } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const rows = await fetchTestLogs('LGPLC_A1', Date.parse('2026-11-01T18:30:00Z'), Date.parse('2026-11-02T18:29:59.999Z'));
    expect(rows).toHaveLength(237);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([1, 2, 3].map((p) => `http://10.102.120.46:3002/api/account/LGEC/testLogs/${p}/100`));
    const init = fetchMock.mock.calls[0][1]!;
    expect(init.method).toBe('PUT');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer eyJ.fake.session', organisation: 'http://10.102.120.46', 'ngsw-bypass': 'true' });
    expect(JSON.parse(init.body as string)).toEqual({ startTime: '2026-11-01T18:30:00.000Z', endTime: '2026-11-02T18:29:59.999Z', devID: 'LGPLC_A1', search: {} });
  });

  it('treats "Invalid Authorization Bearer" with HTTP 200 as an expired session', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: false, errors: ['Invalid Authorization Bearer! please login again'] })));
    await expect(fetchTestLogs('LGPLC_A1', 0, 1)).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it('asks for sign-in without calling IOsense when there is no session', async () => {
    store.clear();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchTestLogs('LGPLC_A1', 0, 1)).rejects.toBeInstanceOf(AuthRequiredError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchTableRows', () => {
  it('reads an RTMS table with getRows3: page 1, then every remaining page of 200', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (_url, init) => {
      const { page } = JSON.parse(init!.body as string);
      const rows = Array.from({ length: page < 3 ? 200 : 12 }, (_, i) => ({ _id: `${page}-${i}`, data: {} }));
      return json({ success: true, data: { totalCount: 412, rows } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const rows = await fetchTableRows('Test_Plan_Approval');
    expect(rows).toHaveLength(412);
    expect(fetchMock.mock.calls.every((c) => c[0] === 'http://10.102.120.46:3002/api/account/table/getRows3' && c[1]!.method === 'PUT')).toBe(true);
    expect(fetchMock.mock.calls.map((c) => JSON.parse(c[1]!.body as string))).toEqual(
      [1, 2, 3].map((page) => ({ devID: 'Test_Plan_Approval', limit: 200, page, rawData: true, exactMatch: false })),
    );
  });
});

describe('contacts', () => {
  it('finds the Department column by name and keeps only the fields the dashboard uses', () => {
    const key = departmentKey([{ columnName: 'Region', columnKey: 'custom_region_1' }, { columnName: ' Department ', columnKey: 'custom_department_x' }]);
    expect(key).toBe('custom_department_x');
    const [c] = toContactRecords(
      [{ _id: 'c1', name: { first: 'Asha  Verma', last: ' ' }, emails: ['Asha@Lab.Example'], customColumnValues: { custom_department_x: '⁠QA Lab' }, jobTitle: '', timeCreated: '2026-01-05T00:00:00Z', mobiles: ['+00 0000000000'], notes: 'n' } as never],
      key,
    );
    expect(c).toEqual({ id: 'c1', name: 'Asha Verma', emails: ['asha@lab.example'], department: 'QA Lab', jobTitle: '', created: Date.parse('2026-01-05T00:00:00Z') });
  });
});

describe('dashboard-config.json', () => {
  it('falls back to the defaults for missing or malformed settings', () => {
    expect(parseConfig(null)).toEqual(DEFAULT_CONFIG);
    const cfg = parseConfig({ iosenseApiUrl: 'http://x:3002/', devices: [{ devID: 'D1' }, { name: 'no id' }], people: { aliases: { Neha: 'c2', bad: 3 } }, taskBoard: { pageSize: -1 } });
    expect(cfg.iosenseApiUrl).toBe('http://x:3002');
    expect(cfg.devices).toEqual([{ devID: 'D1', name: 'D1' }]);
    expect(cfg.people.aliases).toEqual({ Neha: 'c2' });
    // Everyone except Faclon / IOsense addresses by default; no allow-list.
    expect(cfg.people.includeEmailDomains).toEqual([]);
    expect(cfg.people.excludeEmailDomains).toEqual(['faclon.com', 'iosense.io']);
    expect(cfg.taskBoard.pageSize).toBe(10);
    expect(cfg.people.showEveryone).toBe(true);
    expect(cfg.rtms.enabled).toBe(true);
    expect(parseConfig({ people: { showEveryone: false }, rtms: { enabled: 'no' } })).toMatchObject({ people: { showEveryone: false }, rtms: { enabled: true } });
  });
});

describe('read-only', () => {
  it('no source file references an IOsense write endpoint', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    const src = join(__dirname, '..', '..');
    // Code only: comments may name the forbidden endpoints as a warning.
    const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const offenders = files(src)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts'))
      .filter((f) => /updateTestLogs|\/api\/account\/[^'"`]*(update|delete|save|create)/i.test(code(f)));
    expect(offenders).toEqual([]);
  });
});
