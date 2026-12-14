import { AuthRequiredError, getToken, iosenseError } from '@/auth/session';
import { SETTINGS_CONFIG_TYPE, parseSettings, type DashboardSettings } from '@/lib/dashboardSettings';
import { runtimeConfig } from '@/lib/runtimeConfig';
import { CALL_TIMEOUT_MS } from './client';

/**
 * The Settings page's store: IOsense UserConfig, a free-form JSON record per user, tagged with a
 * configType (iosense.md §2.5). Contract from the IOsense SDK catalog (fsv-mcp: userconfig_create,
 * user_config_update_by_id, process_flow_get_by_type); not yet recorded on LG's server.
 *
 * This is the only module that writes to IOsense, and it writes only the signed-in user's own
 * UserConfig record of type SETTINGS_CONFIG_TYPE. The dashboard's client (client.ts) stays read-only.
 * Records belong to the user who saved them: another user reads their own record, not this one.
 */
export const USER_CONFIG_ENDPOINTS = {
  /** GET → {success, data: record}: the user's first record of this type; none = {success:false, errors:"No config found"} (HTTP 200). */
  byType: (configType: string) => `/api/account/processFlow/byType/${encodeURIComponent(configType)}`,
  /** POST {configType, config, title?, description?} → {success, data: record}. */
  create: '/api/account/userConfig',
  /** PUT {configType, config, title?, description?} → {success, data: record}. Upserts: an unknown id creates a record. */
  update: (id: string) => `/api/account/userConfig/${encodeURIComponent(id)}`,
} as const;

/** A UserConfig record as IOsense returns it (fields used here). */
interface RawUserConfig {
  _id?: unknown;
  configType?: unknown;
  config?: unknown;
  updatedAt?: unknown;
}

export interface SettingsRecord {
  /** The UserConfig record's ID, for the next save (PUT). */
  id: string;
  settings: DashboardSettings;
  updatedAt: string | null;
}

const TITLE = 'Manpower Utilization dashboard settings';
const DESCRIPTION = 'Shift, breaks, working days, standard test times, utilization colours and people shown. Saved from the dashboard Settings page.';

/** "No config found": the user has never saved settings. IOsense says so with success:false at HTTP 200. */
const isNotFound = (message: string) => /no config found/i.test(message);

type Reply = { success?: boolean; data?: unknown; errors?: unknown } | null;

/**
 * IOsense's reason, readable: errors come as a string ("No config found"), a list of strings, or a
 * list of {field: message} from its validator ({"configType": "Invalid value"}).
 */
export function reason(json: Reply, fallback: string): string {
  const e = json?.errors;
  if (typeof e === 'string' && e) return e;
  if (Array.isArray(e) && e.length)
    return e
      .map((x) => (x && typeof x === 'object' ? Object.entries(x as Record<string, unknown>).map(([k, v]) => `${k}: ${String(v)}`).join(', ') : String(x)))
      .join('; ');
  return iosenseError(json, fallback);
}

/** One authenticated call. Unreachable or timed out → Error; missing or rejected session → AuthRequiredError; otherwise the reply and its HTTP status. */
async function call(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<{ ok: boolean; json: Reply; status: number }> {
  const token = getToken();
  if (!token) throw new AuthRequiredError('There is no IOsense session in this browser tab yet.');
  const { iosenseApiUrl, iosenseOrganisation } = runtimeConfig();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CALL_TIMEOUT_MS);
  let res: Response;
  let json: Reply;
  try {
    res = await fetch(`${iosenseApiUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
        organisation: iosenseOrganisation,
        'ngsw-bypass': 'true',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: abort.signal,
    });
    json = await res.json().catch(() => null);
  } catch (e) {
    if (abort.signal.aborted) throw new Error(`IOsense did not answer within ${CALL_TIMEOUT_MS / 1000} s.`);
    throw new Error(`Could not reach IOsense at ${iosenseApiUrl}. It is only reachable inside the LG network.`, { cause: e });
  } finally {
    clearTimeout(timer);
  }
  const error = reason(json, `HTTP ${res.status}`);
  if (res.status === 401 || res.status === 403 || /authori[sz]ation|authentication|log+ing-?in|session expired/i.test(error)) {
    throw new AuthRequiredError(`Your IOsense session has expired or was rejected (${error}). Sign in again.`);
  }
  return { ok: res.ok, json, status: res.status };
}

/** A returned record → id + settings, or an Error naming what is wrong. */
function toRecord(data: unknown, defaults?: DashboardSettings): SettingsRecord {
  const r = (data && typeof data === 'object' ? data : {}) as RawUserConfig;
  if (typeof r._id !== 'string' || !r._id) throw new Error('IOsense returned a settings record without an ID.');
  return { id: r._id, settings: parseSettings(r.config, defaults), updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : null };
}

/** The signed-in user's saved settings, or null when they have none yet. */
export async function loadSettings(defaults?: DashboardSettings): Promise<SettingsRecord | null> {
  const { ok, json, status } = await call('GET', USER_CONFIG_ENDPOINTS.byType(SETTINGS_CONFIG_TYPE));
  if (!ok || json?.success === false || json?.data == null) {
    const message = reason(json, ok ? 'IOsense did not return the settings.' : `HTTP ${status}`);
    if (isNotFound(message) || (ok && json?.success !== false && json?.data === null)) return null;
    throw new Error(`The saved settings could not be read: ${message}`);
  }
  return toRecord(json.data, defaults);
}

/** Saves the settings: updates the user's record when its ID is known, else creates one. */
export async function saveSettings(settings: DashboardSettings, id?: string | null): Promise<SettingsRecord> {
  const body = { configType: SETTINGS_CONFIG_TYPE, title: TITLE, description: DESCRIPTION, config: settings };
  const { ok, json, status } = id ? await call('PUT', USER_CONFIG_ENDPOINTS.update(id), body) : await call('POST', USER_CONFIG_ENDPOINTS.create, body);
  if (!ok || !json || json.success === false || json.data == null) throw new Error(`The settings were not saved: ${reason(json, ok ? 'IOsense gave no reason.' : `HTTP ${status}`)}`);
  return toRecord(json.data, settings);
}
