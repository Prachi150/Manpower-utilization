'use client';
import { useCallback, useEffect, useState } from 'react';
import { AuthRequiredError, getToken, signIn, takeTokenFromUrl } from '@/auth/session';
import { defaultSettings, type DashboardSettings } from '@/lib/dashboardSettings';
import { buildPeople } from '@/lib/people';
import { loadRuntimeConfig, runtimeConfig } from '@/lib/runtimeConfig';
import { fetchContacts } from '@/services/iosense/contacts';
import { loadSettings, saveSettings } from '@/services/iosense/userConfig';
import type { Person } from '@/types/workforce';

export type SettingsStatus = 'starting' | 'signedOut' | 'loading' | 'ready';

/**
 * The Settings page's data: sign-in from `?token=` (as the dashboard does), the lab people (read-only,
 * for "people shown"), and the user's saved settings in IOsense UserConfig, with defaults when none.
 */
export function useSettings() {
  const [status, setStatus] = useState<SettingsStatus>('starting');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [defaults, setDefaults] = useState<DashboardSettings>(() => defaultSettings());
  /** What IOsense holds (or the defaults when nothing is saved): the "no unsaved changes" reference. */
  const [saved, setSaved] = useState<DashboardSettings | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Site settings first (which IOsense to call), then any token in the address, used once.
  useEffect(() => {
    let alive = true;
    (async () => {
      const cfg = await loadRuntimeConfig();
      if (alive) setDefaults(defaultSettings(cfg.utilization, undefined, cfg.otherWork));
      const token = takeTokenFromUrl();
      if (token) {
        try {
          await signIn(token);
        } catch (e) {
          if (alive) setAuthError(e instanceof Error ? e.message : 'Sign-in failed.');
        }
      }
      if (alive) setStatus(getToken() ? 'loading' : 'signedOut');
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (status !== 'loading') return;
    let alive = true;
    (async () => {
      const base = defaultSettings(runtimeConfig().utilization, undefined, runtimeConfig().otherWork);
      // People and settings load side by side; without the contact list the rest can still be edited.
      const [contacts, record] = await Promise.allSettled([fetchContacts(), loadSettings(base)]);
      if (!alive) return;
      const failures = [contacts, record].flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
      const auth = failures.find((e) => e instanceof AuthRequiredError);
      if (auth) {
        setAuthError(auth.message);
        setStatus('signedOut');
        return;
      }
      if (contacts.status === 'fulfilled') {
        setPeople(buildPeople(contacts.value, runtimeConfig().people));
        setPeopleError(null);
      } else setPeopleError(contacts.reason instanceof Error ? contacts.reason.message : 'The contact list could not be loaded.');
      if (record.status === 'fulfilled') {
        setLoadError(null);
        setSaved(record.value?.settings ?? base);
        setRecordId(record.value?.id ?? null);
        setUpdatedAt(record.value?.updatedAt ?? null);
        setStatus('ready');
      } else {
        // Without knowing what is saved, a save could overwrite it with defaults: stop here.
        setLoadError(record.reason instanceof Error ? record.reason.message : 'The saved settings could not be loaded.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [status, attempt]);

  const retry = useCallback(() => {
    setLoadError(null);
    setStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  /** Saves to IOsense; on success the saved copy becomes the reference. Throws with a message on failure. */
  const save = useCallback(
    async (settings: DashboardSettings) => {
      try {
        const rec = await saveSettings(settings, recordId);
        setSaved(rec.settings);
        setRecordId(rec.id);
        setUpdatedAt(rec.updatedAt);
        return rec;
      } catch (e) {
        if (e instanceof AuthRequiredError) {
          setAuthError(e.message);
          setStatus('signedOut');
        }
        throw e;
      }
    },
    [recordId],
  );

  return { status, authError, loadError, peopleError, people, defaults, saved, recordId, updatedAt, save, retry };
}
