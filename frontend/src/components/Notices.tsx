'use client';
import { useState } from 'react';
import type { UnmatchedName, UnmatchedReason } from '@/types/workforce';

/** Problems with the data the user should know about, e.g. a device IOsense didn't answer for. */
export function DataNotices({ notices }: { notices: string[] }) {
  if (!notices.length) return null;
  return (
    <div role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <ul className="space-y-1">
        {notices.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

const REASON: Record<UnmatchedReason, string> = {
  'no match': 'matches no one',
  ambiguous: 'matches more than one person',
  blank: 'no inspector entered',
  'alias target unknown': 'alias points to an unknown contact',
};

/**
 * Person values that couldn't be tied to exactly one person: inspectors typed in the test logs, and
 * RTMS emails of lab domains. Their items are on no card until LG adds an alias, so a one-line notice
 * always stays visible; the table (raw value, where it comes from, how many items) opens on demand.
 */
export function UnmatchedNames({ names }: { names: UnmatchedName[] }) {
  const [open, setOpen] = useState(false);
  if (!names.length) return null;
  const items = names.reduce((s, n) => s + n.tests, 0);
  return (
    // A small closed tag by default; the full explanation is its tooltip, the list opens on click.
    <section aria-label="Unmatched names" className={open ? 'mt-6 rounded-lg border border-amber-200 bg-amber-50' : 'mt-6'}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        title={`${names.length} name${names.length === 1 ? '' : 's'} could not be tied to one person, so ${items} item${items === 1 ? ' is' : 's are'} not on any card. Click to ${open ? 'hide' : 'see'} them.`}
        className={`inline-flex items-center gap-1.5 text-left text-[11px] text-amber-800 ${open ? 'px-3 py-1.5' : 'rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 hover:bg-amber-100'}`}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden />
        {names.length} unmatched name{names.length === 1 ? '' : 's'}
      </button>
      {open && (
        <div className="border-t border-amber-100 px-4 pb-3 pt-2">
          <table className="w-full max-w-2xl text-xs">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-1 font-medium">Name as typed</th>
                <th className="py-1 font-medium">Where</th>
                <th className="py-1 font-medium">Items</th>
                <th className="py-1 font-medium">Why</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {names.map((n) => (
                <tr key={`${n.source}|${n.raw}|${n.reason}`}>
                  <td className="py-1.5 pr-4 font-mono text-slate-900">{n.raw || '(blank)'}</td>
                  <td className="py-1.5 pr-4 text-slate-600">{n.source}</td>
                  <td className="py-1.5 pr-4 tabular-nums text-slate-900">{n.tests}</td>
                  <td className="py-1.5 text-slate-600">{REASON[n.reason]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-slate-500">
            To fix one, add it to <code className="font-mono">people.aliases</code> in <code className="font-mono">dashboard-config.json</code>{' '}with the
            person&apos;s contact ID (shown when you open their card). Names are never guessed.
          </p>
        </div>
      )}
    </section>
  );
}
