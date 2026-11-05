import { runtimeConfig } from '@/lib/runtimeConfig';

/**
 * IOsense sign-in with an SSO token (IOsense → Profile → Generate Token → SSO token) passed in the
 * dashboard's address, adapted from the Chamber Utilisation dashboard. The one-time SSO token is
 * exchanged for a session token, which is kept in sessionStorage only: never in the build, a config
 * file or localStorage.
 */
const KEY = 'manpowerVisibility.iosense.session';

/** The user must sign in: no session yet, or IOsense rejected it. */
export class AuthRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

export const getToken = (): string | null => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};

const setToken = (token: string) => {
  try {
    sessionStorage.setItem(KEY, token.trim().replace(/^Bearer\s+/i, ''));
  } catch {
    /* storage unavailable: the user signs in again next load */
  }
};

export const signOut = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
};

/** IOsense error bodies look like {"success":false,"errors":["…"]}, sometimes with HTTP 200. */
export function iosenseError(json: unknown, fallback: string): string {
  const j = json as { errors?: unknown; message?: unknown } | null;
  if (Array.isArray(j?.errors) && j.errors.length) return j.errors.map(String).join('; ');
  if (typeof j?.message === 'string' && j.message) return j.message;
  return fallback;
}

/** Session tokens are JWE strings ("eyJ…"); SSO tokens are not. */
const looksLikeSessionToken = (v: string) => /^(Bearer\s+)?eyJ/i.test(v.trim());

/** Exchanges an SSO token for a session (or, for debugging, stores a pasted session token). */
export async function signIn(value: string): Promise<void> {
  const token = value.trim();
  if (!token) throw new Error('Paste your IOsense SSO token.');
  if (looksLikeSessionToken(token)) {
    setToken(token);
    return;
  }
  const { iosenseApiUrl, iosenseOrganisation } = runtimeConfig();
  let res: Response;
  try {
    res = await fetch(`${iosenseApiUrl}/api/retrieve-sso-token/${encodeURIComponent(token)}`, {
      headers: { Accept: 'application/json', organisation: iosenseOrganisation, 'ngsw-bypass': 'true' },
      cache: 'no-store',
    });
  } catch {
    throw new Error(`Could not reach IOsense at ${iosenseApiUrl}. It is only reachable inside the LG network.`);
  }
  const json = (await res.json().catch(() => null)) as { success?: boolean; token?: string } | null;
  if (!res.ok || !json?.success || typeof json.token !== 'string') {
    throw new Error(`SSO token was not accepted: ${iosenseError(json, `HTTP ${res.status}`)}`);
  }
  setToken(json.token);
}

/** The raw `token` value in a query or fragment string. Read by hand: URLSearchParams turns a "+" into a space. */
const rawToken = (part: string) => part.match(/(?:^[?#]|&)token=([^&]*)/)?.[1];

/**
 * The dashboard signs in only from its address, in IOsense's format: `?token=<token>` (or `#token=<token>`).
 * Read once, then removed from the address bar and history.
 */
export function takeTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const { hash, search, pathname } = window.location;
  const raw = rawToken(search) ?? rawToken(hash);
  if (raw === undefined) return null;
  const query = new URLSearchParams(search);
  query.delete('token');
  const rest = hash.replace(/(?:^#|&)token=[^&]*/, '').replace(/^&/, '');
  window.history.replaceState(null, '', pathname + (query.toString() ? `?${query}` : '') + (rest && rest !== '#' ? `#${rest.replace(/^#/, '')}` : ''));
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return raw.trim() || null;
  }
}
