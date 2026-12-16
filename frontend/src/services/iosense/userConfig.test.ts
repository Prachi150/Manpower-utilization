import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthRequiredError } from '@/auth/session';
import { defaultSettings } from '@/lib/dashboardSettings';
import { loadSettings, saveSettings } from './userConfig';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  store.set('manpowerVisibility.iosense.session', 'eyJ.fake.session');
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const API = 'http://10.102.120.46:3002';
const ID = '6793359c233b412eaa50e88c';

describe('settings in IOsense UserConfig', () => {
  it('reads the user record by configType; "No config found" (HTTP 200) means nothing saved yet', async () => {
    const fetchMock = vi.fn(async () => json({ success: false, errors: 'No config found' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await loadSettings()).toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API}/api/account/processFlow/byType/manpowerDashboardSettings`);
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer eyJ.fake.session', organisation: 'http://10.102.120.46', 'ngsw-bypass': 'true' });
  });

  it('parses a saved record, and reports a permission denial (HTTP 200, success:false) as an error', async () => {
    const saved = { ...defaultSettings(), shift: { ...defaultSettings().shift, start: '08:00', end: '16:00' } };
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: true, data: { _id: ID, configType: 'manpowerDashboardSettings', config: saved, updatedAt: '2026-12-14T10:00:00.000Z' } })));
    expect(await loadSettings()).toEqual({ id: ID, settings: saved, updatedAt: '2026-12-14T10:00:00.000Z' });
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: false, errors: ['You Do not have permissions to do so'] })));
    await expect(loadSettings()).rejects.toThrow('The saved settings could not be read: You Do not have permissions to do so');
  });

  it('creates the record on first save (POST), then updates it by ID (PUT)', async () => {
    const settings = defaultSettings();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(init!.body as string);
      return json({ success: true, data: { _id: ID, ...body, updatedAt: '2026-12-14T10:00:00.000Z' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect(await saveSettings(settings)).toEqual({ id: ID, settings, updatedAt: '2026-12-14T10:00:00.000Z' });
    await saveSettings(settings, ID);
    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init!.method, JSON.parse(init!.body as string)]);
    expect(calls.map((c) => c.slice(0, 2))).toEqual([
      [`${API}/api/account/userConfig`, 'POST'],
      [`${API}/api/account/userConfig/${ID}`, 'PUT'],
    ]);
    expect(calls[0][2]).toEqual({ configType: 'manpowerDashboardSettings', title: 'Manpower Utilization dashboard settings', description: expect.any(String), config: settings });
  });

  it('a failed save says why; an expired session asks to sign in again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: false, errors: [{ configType: 'Invalid value' }] }, 422)));
    await expect(saveSettings(defaultSettings())).rejects.toThrow('The settings were not saved: configType: Invalid value');
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: false, errors: ['Invalid Authorization Bearer! please login again'] })));
    await expect(saveSettings(defaultSettings())).rejects.toBeInstanceOf(AuthRequiredError);
    store.clear();
    await expect(loadSettings()).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it('only this module calls UserConfig; the dashboard stays read-only', () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    const src = join(__dirname, '..', '..');
    // Code only: comments may name the module or its endpoints.
    const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const users = files(src).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.(test|spec)\.ts$/.test(f) && /\/api\/account\/(userConfig|processFlow)/.test(code(f)));
    expect(users.map((f) => f.slice(src.length + 1))).toEqual(['services/iosense/userConfig.ts']);
    // The Settings page saves; the dashboard's loader only reads (loadSettings).
    const importers = files(src).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.(test|spec)\.ts$/.test(f) && /iosense\/userConfig'/.test(code(f)));
    expect(importers.map((f) => f.slice(src.length + 1))).toEqual(['hooks/useSettings.ts', 'services/workforceService.ts']);
    expect(code(join(src, 'services/workforceService.ts'))).not.toMatch(/saveSettings/);
  });
});
