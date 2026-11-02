import { AuthRequiredError, getToken, iosenseError } from '@/auth/session';
import { runtimeConfig } from '@/lib/runtimeConfig';

/** A call IOsense has not answered by then fails, so one stuck device cannot hold up the page. */
export const CALL_TIMEOUT_MS = 60_000;

/**
 * Read-only IOsense calls used by this dashboard (details and evidence: iosense.md §2).
 * Write calls seen in the recordings, such as PUT /api/account/LGEC/updateTestLogs, must never be
 * added here.
 */
export const ENDPOINTS = {
  /** PUT {startTime, endTime, devID, search: {}} → {totalCount, data[]}: tests overlapping the window. */
  testLogs: (page: number, limit: number) => `/api/account/LGEC/testLogs/${page}/${limit}`,
  /** GET → [contact]: the whole contact list, no paging. */
  contacts: '/api/account/contact',
  /** GET → [column]: custom contact columns, including Department. */
  contactColumns: '/api/account/contact/customColumns',
  /** PUT {devID, limit, page, rawData: true, exactMatch: false} → {totalCount, rows[]}: an RTMS table's rows. */
  tableRows: '/api/account/table/getRows3',
} as const;

/**
 * One authenticated read. Every failure becomes an Error; a missing or rejected session becomes
 * AuthRequiredError. Despite the verb, the testLogs PUT is a read.
 */
export async function iosense<T>(method: 'GET' | 'PUT', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = getToken();
  if (!token) throw new AuthRequiredError('There is no IOsense session in this browser tab yet.');
  const { iosenseApiUrl, iosenseOrganisation } = runtimeConfig();
  // Aborts on the caller's signal or after the time limit, whichever comes first.
  const call = new AbortController();
  const timer = setTimeout(() => call.abort(), CALL_TIMEOUT_MS);
  const cancel = () => call.abort();
  if (signal?.aborted) call.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  let res: Response;
  let json: { success?: boolean; data?: T } | null;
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
      signal: call.signal,
    });
    json = await res.json().catch((e: unknown) => {
      if (call.signal.aborted) throw e;
      return null;
    });
  } catch (e) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (call.signal.aborted) throw new Error(`IOsense did not answer within ${CALL_TIMEOUT_MS / 1000} s.`);
    throw new Error(`Could not reach IOsense at ${iosenseApiUrl}. It is only reachable inside the LG network.`, { cause: e });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  const error = iosenseError(json, `IOsense ${path} returned HTTP ${res.status}`);
  // An expired session can come back as HTTP 200 with {"success":false,"errors":["Invalid Authorization Bearer! …"]}.
  if (res.status === 401 || res.status === 403 || /authori[sz]ation|authentication|log+ing-?in/i.test(error)) {
    throw new AuthRequiredError(`Your IOsense session has expired or was rejected (${error}). Sign in again.`);
  }
  if (!res.ok || !json || json.success === false || json.data === undefined) throw new Error(error);
  return json.data;
}
