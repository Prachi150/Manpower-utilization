'use client';
import { useState } from 'react';
import type { StatusDef, Test } from '@/types/workforce';

/** Tests listed in an open row; the rest are in the person's popup. */
const PREVIEW = 3;

/**
 * Count per status, as accordion rows: each row is a bordered button (the whole row toggles), with a
 * round chevron, so the rows read as separate and clickable. An open row lists the newest tests of
 * that status, completed ones with their report, beside a strip in the status colour.
 * Clicks inside the rows stay off the card; the rest of the card opens the person's popup.
 */
export default function TaskBreakdown({ statuses, tests }: { statuses: StatusDef[]; tests: Test[] }) {
  // One row open at a time: opening a row closes the other, so every card keeps the same height.
  const [openKey, setOpenKey] = useState<string | null>(null);

  return (
    <div className="mt-2.5">
      <p className="text-sm font-medium text-slate-700 mb-1">Test Status Breakdown</p>
      <div className="space-y-1.5">
        {statuses.map((s) => {
          const list = tests.filter((t) => t.status === s.key);
          const isOpen = openKey === s.key && list.length > 0;
          return (
            <div
              key={s.key}
              className={`rounded-lg border transition ${isOpen ? 'border-slate-300 bg-white shadow-sm' : list.length ? 'border-slate-200 bg-slate-50' : 'border-slate-100 bg-white'}`}
            >
              <button
                type="button"
                disabled={!list.length}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenKey(isOpen ? null : s.key);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                aria-expanded={!!isOpen}
                aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${s.label}`}
                className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-slate-700 enabled:hover:bg-slate-100 enabled:cursor-pointer disabled:cursor-default focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                <span
                  aria-hidden
                  className={`flex w-5 h-5 shrink-0 items-center justify-center rounded-full border ${
                    list.length ? (isOpen ? 'border-indigo-300 bg-indigo-50 text-indigo-600' : 'border-slate-300 bg-white text-slate-600') : 'border-slate-200 text-slate-300'
                  }`}
                >
                  <svg className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </span>
                <span className={`w-2.5 h-2.5 shrink-0 rounded-sm ${s.color}`} />
                <span className={list.length ? '' : 'text-slate-400'}>{s.label}</span>
                <span className={`ml-auto font-semibold tabular-nums ${list.length ? 'text-slate-900' : 'text-slate-400'}`}>{list.length}</span>
              </button>
              {isOpen && (
                <div className="relative mx-2 mb-2 mt-0.5 pl-3">
                  <div aria-hidden className={`absolute left-0 top-0 bottom-0 w-1 rounded-full ${s.color}`} />
                  <ul className="space-y-1">
                    {list.slice(0, PREVIEW).map((t) => (
                      <li key={t.id} className="flex items-center gap-2 text-sm text-slate-700">
                        <span className="truncate">{t.testName}</span>
                        <span className="ml-auto shrink-0 text-xs text-slate-500">{t.deviceName}</span>
                        {/* A completed test links its plan's latest result report; the click stays off the card */}
                        {t.reportUrl && (
                          <a
                            href={t.reportUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="shrink-0 text-xs font-medium text-indigo-600 hover:underline"
                            aria-label={`Open the result report for ${t.testName}`}
                          >
                            Report ↗
                          </a>
                        )}
                      </li>
                    ))}
                    {list.length > PREVIEW && <li className="text-xs text-slate-500">+{list.length - PREVIEW} more in their work list</li>}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
