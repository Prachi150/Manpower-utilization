'use client';
import { useEffect, useMemo, useState } from 'react';
import TestCard from './TestCard';
import { avatarColor, fmtHours, fmtPercent } from '@/lib/format';
import { devicePageUrl } from '@/lib/runtimeConfig';
import { norm } from '@/lib/text';
import type { PersonSummary, StatusDef, StatusKey } from '@/types/workforce';

interface Props {
  summary: PersonSummary;
  statuses: StatusDef[];
  rangeLabel: string;
  /** Tests per page in each column ("Show more" adds this many). */
  pageSize: number;
  onClose: () => void;
}

/** One person's tests in the range: a column per status, newest first, paged inside each column. */
export default function InspectorTaskBoard({ summary, statuses, rangeLabel, pageSize, onClose }: Props) {
  const { person, tests } = summary;
  const [query, setQuery] = useState('');
  const [type, setType] = useState('All');
  const [shown, setShown] = useState<Partial<Record<StatusKey, number>>>({});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const types = useMemo(() => ['All', ...new Set(tests.map((t) => t.testType))], [tests]);
  const visible = useMemo(() => {
    const q = norm(query);
    return tests.filter(
      (t) =>
        (type === 'All' || t.testType === type) &&
        (!q || [t.testName, t.partName, t.partNumber, t.supplier, t.deviceName, t.planId ?? ''].some((f) => norm(f).includes(q))),
    );
  }, [tests, query, type]);

  // A new search or filter starts every column from its first page.
  const filter = (apply: () => void) => {
    apply();
    setShown({});
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100" role="dialog" aria-modal="true" aria-label={`${person.name} tasks`}>
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center gap-4 flex-wrap">
        <button onClick={onClose} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800" aria-label="Back to dashboard">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Dashboard
        </button>
        <div className="h-6 w-px bg-slate-200" />
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white font-semibold ${avatarColor(person.id)}`}>
            {person.initials}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 leading-tight truncate">{person.name}</h2>
            <p className="text-xs text-indigo-600 font-medium">{person.department}</p>
            <p className="text-[10px] text-slate-400 font-mono" title="IOsense contact ID, for people.aliases in dashboard-config.json">
              Contact ID {person.id}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 ml-auto flex-wrap">
          <span className="rounded-md bg-slate-100 px-2 py-1">{rangeLabel}</span>
          <span className="rounded-md bg-slate-100 px-2 py-1">
            <b className="text-slate-900">{fmtPercent(summary.utilization)}</b> time with tests running
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-1">
            <b className="text-slate-900">{fmtHours(summary.assignedHours)}</b> / {fmtHours(summary.totalHours)}
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-1">
            <b className="text-slate-900">{tests.length}</b> test{tests.length === 1 ? '' : 's'}
          </span>
        </div>
      </header>

      <div className="px-6 py-3 flex items-center gap-3 flex-wrap">
        <div className="relative w-full max-w-xs">
          <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => filter(() => setQuery(e.target.value))}
            placeholder="Search tests, parts, chambers, plan IDs..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        {types.length > 2 && (
          <div className="flex items-center gap-1" role="group" aria-label="Test type">
            {types.map((t) => (
              <button
                key={t}
                onClick={() => filter(() => setType(t))}
                aria-pressed={type === t}
                className={`rounded-md px-2.5 py-1.5 text-xs border ${
                  type === t ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-x-auto px-6 pb-4 thin-scroll">
        <div className="flex gap-3 h-full items-start">
          {statuses.map((s) => {
            const col = visible.filter((t) => t.status === s.key);
            const limit = shown[s.key] ?? pageSize;
            return (
              <section key={s.key} className="w-80 shrink-0 max-h-full flex flex-col rounded-xl bg-slate-200/60" aria-label={s.label}>
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <span className={`w-2.5 h-2.5 rounded-sm ${s.color}`} />
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">{s.label}</span>
                  <span className="text-xs text-slate-500 tabular-nums">{col.length}</span>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 space-y-2 thin-scroll">
                  {col.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500">No tests</p>
                  ) : (
                    col.slice(0, limit).map((t) => <TestCard key={t.id} test={t} status={s} deviceUrl={devicePageUrl(t.devID)} />)
                  )}
                  {col.length > limit && (
                    <button
                      type="button"
                      onClick={() => setShown({ ...shown, [s.key]: limit + pageSize })}
                      className="w-full rounded-md border border-slate-300 bg-white py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Show {Math.min(pageSize, col.length - limit)} more · {Math.min(limit, col.length)} of {col.length}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
