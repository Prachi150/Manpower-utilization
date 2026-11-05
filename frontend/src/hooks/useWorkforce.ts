'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthRequiredError, signIn, signOut, takeTokenFromUrl } from '@/auth/session';
import { loadRuntimeConfig } from '@/lib/runtimeConfig';
import { loadWorkforce } from '@/services/workforceService';
import type { Range, WorkforceView } from '@/types/workforce';

type Status = 'starting' | 'loading' | 'ready' | 'error' | 'signin';

/**
 * Loads the site settings, signs in from a `?token=` / `#token=` token in the address if there is one,
 * then loads the selected range. While a new range loads, the previous view stays on screen
 * (`isRefreshing`). A missing or rejected session shows how to open the dashboard with a token.
 */
export function useWorkforce(range: Range | null) {
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<WorkforceView | null>(null);
  const [status, setStatus] = useState<Status>('starting');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Why the token in the address was refused; kept over the later "no session" error.
  const [ssoError, setSsoError] = useState<string | null>(null);
  // Refresh re-reads the RTMS tables too; a new date range reuses them.
  const refresh = useRef(false);

  // Settings first, so every call goes to this site's IOsense; then any token in the address, used once.
  useEffect(() => {
    let alive = true;
    (async () => {
      await loadRuntimeConfig();
      const token = takeTokenFromUrl();
      if (token) {
        try {
          await signIn(token);
        } catch (e) {
          if (alive) setSsoError(e instanceof Error ? e.message : 'Sign-in failed.');
        }
      }
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // A #token= added to the address of an open page (only the #fragment changes, so the browser doesn't reload; a ?token= reloads the page).
  useEffect(() => {
    if (!ready) return;
    const onHash = async () => {
      const token = takeTokenFromUrl();
      if (!token) return;
      try {
        await signIn(token);
        setSsoError(null);
      } catch (e) {
        setSsoError(e instanceof Error ? e.message : 'Sign-in failed.');
      }
      setAttempt((n) => n + 1);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [ready]);

  const start = range?.start;
  const end = range?.end;
  useEffect(() => {
    if (!ready || start == null || end == null) return;
    const ac = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- request lifecycle state.
    setStatus('loading');
    const fresh = refresh.current;
    refresh.current = false;
    loadWorkforce({ start, end }, { asOf: Date.now(), signal: ac.signal, refresh: fresh })
      .then((v) => {
        if (ac.signal.aborted) return;
        setView(v);
        setError(null);
        setStatus('ready');
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
        setError(e instanceof Error ? e.message : 'Unable to load the workforce data.');
        if (e instanceof AuthRequiredError) {
          setView(null);
          setStatus('signin');
        } else setStatus('error');
      });
    return () => ac.abort();
  }, [ready, start, end, attempt]);

  /** Reloads from IOsense (Refresh, or after signing in). */
  const reload = useCallback(() => {
    refresh.current = true;
    setAttempt((n) => n + 1);
  }, []);

  const leave = useCallback(() => {
    signOut();
    setView(null);
    setError('You signed out.');
    setSsoError(null);
    setStatus('signin');
  }, []);

  return {
    view,
    status,
    error: status === 'signin' ? (ssoError ?? error) : error,
    isInitialLoad: (status === 'loading' || status === 'starting') && view == null,
    isRefreshing: status === 'loading' && view != null,
    reload,
    signOut: leave,
  };
}
