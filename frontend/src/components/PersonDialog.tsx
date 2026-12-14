'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import UtilizationTile from './UtilizationTile';
import { ActivityRow, PendingRow, TestRow } from './WorkRows';
import { avatarColor, fmtHours, fmtTestType, shiftHours, utilizationWorking } from '@/lib/format';
import type { UtilizationRule } from '@/lib/utilization';
import { devicePageUrl, planPageUrl } from '@/lib/runtimeConfig';
import { norm } from '@/lib/text';
import type { ActivityKind, PersonSummary, StatusDef } from '@/types/workforce';

interface Props {
  summary: PersonSummary;
  statuses: StatusDef[];
  rangeLabel: string;
  rule: UtilizationRule;
  /** Rows per section before "Show more" (which adds this many). */
  pageSize: number;
  /** "Now", for how long approvals have been waiting. */
  asOf: number;
  onClose: () => void;
}

/** RTMS sections after the test-status sections. */
const WORK_SECTIONS: { key: string; label: string; color: string; kinds: ActivityKind[] }[] = [
  { key: 'approvals', label: 'Approvals given', color: 'bg-violet-500', kinds: ['planApproval', 'resultApproval'] },
  { key: 'uploads', label: 'Results uploaded', color: 'bg-cyan-600', kinds: ['resultUpload'] },
  { key: 'plans', label: 'Plans & reports', color: 'bg-slate-500', kinds: ['planRequested', 'planOperator', 'resultRequested'] },
];

/**
 * Everything on one person's plate, as a popup over the dashboard: their tests in the range by
 * status, then their RTMS work in the range, then approvals waiting on them now (the card itself
 * shows tests only). One list, a section per
 * kind (empty sections left out), newest first (waiting: oldest first), paged inside each section.
 */
export default function PersonDialog({ summary, statuses, rangeLabel, rule, pageSize, asOf, onClose }: Props) {
  const hours = shiftHours(summary, rule);
  const { person, tests, activities, waiting } = summary;
  const [query, setQuery] = useState('');
  const [type, setType] = useState('All');
  const [shown, setShown] = useState<Record<string, number>>({});
  // Sections are accordions: all open at first; a header click collapses or expands one.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    // Keyboard focus moves into the popup; the page behind doesn't scroll.
    panel.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const q = norm(query);
  const hit = (...fields: (string | undefined)[]) => !q || fields.some((f) => norm(f).includes(q));
  const types = useMemo(() => ['All', ...new Set(tests.map((t) => t.testType))], [tests]);
  const visibleTests = tests.filter(
    (t) => (type === 'All' || t.testType === type) && hit(t.testName, t.partName, t.partNumber, t.supplier, t.deviceName, t.planId),
  );
  const visibleWork = activities.filter((a) => hit(a.title, a.planId, a.stage, a.detail));
  const visibleWaiting = waiting.filter((w) => hit(w.title, w.planId, w.stage));
  const others = activities.length + waiting.length;

  // A new search or filter starts every section from its first page.
  const filter = (apply: () => void) => {
    apply();
    setShown({});
  };

  /** One section of the list: a header that opens or collapses it, the first rows, and "Show more". */
  const section = <T,>(key: string, label: string, color: string, list: T[], render: (item: T) => React.ReactNode) => {
    const limit = shown[key] ?? pageSize;
    const open = !collapsed[key];
    return (
      <section key={key} aria-label={label}>
        {/* A bar per section, with a strip in the section's colour and a round chevron, so sections read apart. */}
        <h3 className="sticky top-0 z-10">
          <button
            type="button"
            onClick={() => setCollapsed({ ...collapsed, [key]: open })}
            aria-expanded={open}
            className="relative flex w-full items-center gap-2.5 border-y border-slate-200 bg-slate-100 py-2.5 pl-5 pr-4 text-left hover:bg-slate-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400"
          >
            <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${color}`} />
            <span
              aria-hidden
              className={`flex w-6 h-6 shrink-0 items-center justify-center rounded-full border ${open ? 'border-indigo-300 bg-indigo-50 text-indigo-600' : 'border-slate-300 bg-white text-slate-600'}`}
            >
              <svg className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </span>
            <span className={`w-2.5 h-2.5 shrink-0 rounded-sm ${color}`} aria-hidden />
            <span className="text-sm font-bold text-slate-900">{label}</span>
            <span className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold tabular-nums text-slate-700">{list.length}</span>
            <span className="ml-auto text-xs font-semibold text-indigo-600">{open ? 'Collapse' : 'Expand'}</span>
          </button>
        </h3>
        {open && (
          // The section's rows, tied to its bar by a faded strip in the same colour.
          <div className="relative pl-1.5">
            <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 opacity-25 ${color}`} />
            {list.length === 0 ? (
              <p className="px-4 py-3 text-xs text-slate-500">No matches</p>
            ) : (
              <div className="divide-y divide-slate-100">{list.slice(0, limit).map(render)}</div>
            )}
            {list.length > limit && (
              <button
                type="button"
                onClick={() => setShown({ ...shown, [key]: limit + pageSize })}
                className="mx-4 mb-2.5 mt-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Show {Math.min(pageSize, list.length - limit)} more · {Math.min(limit, list.length)} of {list.length}
              </button>
            )}
          </div>
        )}
      </section>
    );
  };

  // Sections the person has anything in (before searching); nothing at all → an empty note.
  type Part = { key: string; node: React.ReactNode };
  const parts: Part[] = [];
  const add = <T,>(key: string, label: string, color: string, has: boolean, list: T[], render: (item: T) => React.ReactNode) =>
    has && parts.push({ key, node: section(key, label, color, list, render) });
  for (const s of statuses) {
    add(s.key, s.label, s.color, tests.some((t) => t.status === s.key), visibleTests.filter((t) => t.status === s.key), (t) => (
      <TestRow key={t.id} test={t} dot={s.color} deviceUrl={devicePageUrl(t.devID)} rule={rule} />
    ));
  }
  for (const c of WORK_SECTIONS) {
    add(c.key, c.label, c.color, activities.some((a) => c.kinds.includes(a.kind)), visibleWork.filter((a) => c.kinds.includes(a.kind)), (a) => (
      <ActivityRow key={a.id} item={a} dot={c.color} url={a.link ?? (a.kind === 'planApproval' && a.planId ? planPageUrl(a.planId) : null)} />
    ));
  }
  // Approvals waiting on them come last: the popup leads with their own tests.
  add('waiting', 'Waiting for approval', 'bg-amber-500', waiting.length > 0, visibleWaiting, (w) => (
    <PendingRow key={w.id} item={w} now={asOf} url={w.link ?? (w.kind === 'plan' && w.planId ? planPageUrl(w.planId) : null)} />
  ));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 sm:p-8"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`${person.name} tasks`}
        className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl outline-none"
      >
        <header className="flex items-start gap-3 border-b border-slate-200 px-4 py-3">
          <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white font-semibold ${avatarColor(person.id)}`}>
            {person.initials}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900 leading-tight truncate">{person.name}</h2>
            <p className="text-xs text-indigo-600 font-medium">
              {person.department}
              <span className="ml-2 font-mono text-[10px] font-normal text-slate-400" title="IOsense contact ID, for people.aliases in dashboard-config.json">
                Contact ID {person.id}
              </span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              <span className="rounded bg-slate-100 px-1.5 py-0.5">{rangeLabel}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5" title={utilizationWorking(summary, rule)}>
                Test time <b className="text-slate-900">{fmtHours(summary.assignedHours)}</b> / {fmtHours(summary.totalHours)} productive
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 tabular-nums">
                Shift {fmtHours(hours.shift)} − lunch, tea &amp; meeting {fmtHours(hours.breaks)} = {fmtHours(hours.productive)} productive
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5">
                <b className="text-slate-900">{tests.length}</b> test{tests.length === 1 ? '' : 's'}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5">
                <b className="text-slate-900">{others}</b> other item{others === 1 ? '' : 's'}
              </span>
            </div>
          </div>
          <UtilizationTile percent={summary.utilization} title={utilizationWorking(summary, rule)} />
          <button onClick={onClose} className="-mr-1 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </header>

        {parts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2">
            <div className="relative min-w-[200px] flex-1">
              <svg className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
              </svg>
              <input
                type="text"
                value={query}
                onChange={(e) => filter(() => setQuery(e.target.value))}
                placeholder="Search tests, plans, parts, chambers, plan IDs..."
                className="w-full rounded-md border border-slate-200 py-1.5 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            {types.length > 2 && (
              <div className="flex items-center gap-1" role="group" aria-label="Test type">
                {types.map((t) => (
                  <button
                    key={t}
                    onClick={() => filter(() => setType(t))}
                    aria-pressed={type === t}
                    className={`rounded-md px-2 py-1 text-xs border ${
                      type === t ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {t === 'All' ? t : fmtTestType(t)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto thin-scroll">
          {parts.length ? parts.map((part) => part.node) : <p className="px-4 py-10 text-center text-sm text-slate-500">Nothing in this range, and no approvals waiting.</p>}
        </div>
      </div>
    </div>
  );
}
