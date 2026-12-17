'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '@/hooks/useSettings';
import { settingsProblems, type DashboardSettings } from '@/lib/dashboardSettings';
import { fmtDateTime } from '@/lib/format';
import { runtimeConfig } from '@/lib/runtimeConfig';
import SignInNotice from '../SignInNotice';
import BandsSection from './BandsSection';
import OtherWorkSection from './OtherWorkSection';
import PeopleSection from './PeopleSection';
import ShiftSection from './ShiftSection';
import StandardTimesSection from './StandardTimesSection';

/** What gets saved: names and match words trimmed, empty match words dropped, lists de-duplicated. */
function tidy(s: DashboardSettings): DashboardSettings {
  return {
    ...s,
    shift: { ...s.shift, breaks: s.shift.breaks.map((b) => ({ ...b, label: b.label.trim() })), workingDays: [...new Set(s.shift.workingDays)].sort((a, b) => a - b) },
    utilization: {
      ...s.utilization,
      standardTimes: s.utilization.standardTimes.map((r) => ({ ...r, test: r.test.trim(), match: r.match.map((m) => m.trim()).filter(Boolean) })),
    },
    people: { ...s.people, contactIds: [...new Set(s.people.contactIds)] },
    otherWork: { people: s.otherWork.people.map((r) => ({ value: r.value.trim(), label: r.label.trim(), contactId: r.contactId.trim() })) },
  };
}

const same = (a: DashboardSettings | null, b: DashboardSettings | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Settings for the dashboard, kept in the signed-in user's IOsense UserConfig (configType
 * manpowerDashboardSettings). A separate page: the dashboard does not read these yet.
 */
export default function SettingsPage() {
  const s = useSettings();
  /** The user's edits; null = none, so the form shows what IOsense holds (or the defaults). */
  const [edits, setEdits] = useState<DashboardSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const draft = edits ?? s.saved;
  const clean = useMemo(() => (draft ? tidy(draft) : null), [draft]);
  const problems = useMemo(() => (clean ? settingsProblems(clean) : []), [clean]);
  const dirty = !!clean && !same(clean, s.saved);

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = async () => {
    if (!clean || problems.length) return;
    setSaving(true);
    setMessage(null);
    try {
      await s.save(clean);
      setEdits(null);
      setMessage({ tone: 'ok', text: 'Saved to your IOsense user config.' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'The settings were not saved.' });
    } finally {
      setSaving(false);
    }
  };

  const update = (patch: (d: DashboardSettings) => DashboardSettings) => {
    setMessage(null);
    setEdits((e) => {
      const base = e ?? s.saved;
      return base ? patch(base) : e;
    });
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="min-w-0">
            <Link href="/" className="text-xs font-semibold text-indigo-600 hover:underline">
              ← Manpower Utilization
            </Link>
            <h1 className="text-lg font-bold text-slate-900">Dashboard settings</h1>
            <p className="text-xs text-slate-500" aria-label="Save status">
              {s.status !== 'ready'
                ? 'Saved in your IOsense user config.'
                : s.recordId
                  ? `Saved in your IOsense user config${s.updatedAt ? ` · last saved ${fmtDateTime(Date.parse(s.updatedAt))}` : ''}.`
                  : 'Not saved yet: showing the values the dashboard uses today.'}
            </p>
          </div>
          {s.status === 'ready' && draft && (
            <div className="flex flex-wrap items-center gap-2">
              {dirty && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">Unsaved changes</span>}
              <button
                type="button"
                onClick={() => update(() => s.defaults)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                title="Fill the form with the values the dashboard uses today (nothing is saved until you click Save)"
              >
                Reset to defaults
              </button>
              <button
                type="button"
                onClick={() => {
                  setMessage(null);
                  setEdits(null);
                }}
                disabled={!dirty}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Discard changes
              </button>
              <button
                type="button"
                onClick={save}
                disabled={!dirty || problems.length > 0 || saving}
                className="rounded-md bg-indigo-600 px-4 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-indigo-300"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] space-y-4 px-6 py-5">
        {s.status === 'signedOut' ? (
          <SignInNotice reason={s.authError} portalUrl={runtimeConfig().iosenseOrganisation} />
        ) : s.loadError ? (
          <div role="alert" className="mx-auto max-w-xl rounded-xl border border-red-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-red-800">The saved settings could not be loaded</h2>
            <p className="mt-1 text-sm text-slate-700">{s.loadError}</p>
            <p className="mt-1 text-xs text-slate-500">Nothing can be saved until they load, so saved settings are never overwritten by mistake.</p>
            <button type="button" onClick={s.retry} className="mt-3 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Try again
            </button>
          </div>
        ) : s.status !== 'ready' || !draft ? (
          <p role="status" className="py-16 text-center text-sm text-slate-500">
            Loading settings from IOsense…
          </p>
        ) : (
          <>
            {message && (
              <p role={message.tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${message.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'}`}>
                {message.text}
              </p>
            )}
            {problems.length > 0 && (
              <div role="alert" aria-label="Fix before saving" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900">
                <p className="font-bold">Fix before saving:</p>
                <ul className="mt-1 list-disc pl-5">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            <ShiftSection shift={draft.shift} onChange={(shift) => update((d) => ({ ...d, shift }))} />
            <BandsSection bands={draft.utilization.bands} onChange={(bands) => update((d) => ({ ...d, utilization: { ...d.utilization, bands } }))} />
            <StandardTimesSection util={draft.utilization} onChange={(utilization) => update((d) => ({ ...d, utilization }))} />
            <PeopleSection value={draft.people} onChange={(people) => update((d) => ({ ...d, people }))} people={s.people} error={s.peopleError} />
            <OtherWorkSection value={draft.otherWork} onChange={(otherWork) => update((d) => ({ ...d, otherWork }))} people={s.people} error={s.peopleError} />
          </>
        )}
      </main>
    </div>
  );
}
