'use client';
import { useState } from 'react';
import type { StatusDef, Test } from '@/types/workforce';

const PREVIEW = 5;

/** Count per status; the chevron lists the newest tests of that status, completed ones with their report. Clicks elsewhere reach the card. */
export default function TaskBreakdown({ statuses, tests }: { statuses: StatusDef[]; tests: Test[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});

  return (
    <div className="mt-2.5">
      <p className="text-sm font-bold text-slate-800 mb-0.5">Test Status Breakdown</p>
      <div className="divide-y divide-slate-100">
        {statuses.map((s) => {
          const list = tests.filter((t) => t.status === s.key);
          const isOpen = open[s.key] && list.length > 0;
          return (
            <div key={s.key} className="py-1">
              <div className="w-full flex items-center justify-between text-sm font-semibold text-slate-700">
                <span className="flex items-center gap-2">
                  {/* Only the chevron expands, so the rest of the row can open the person's popup */}
                  <button
                    type="button"
                    disabled={!list.length}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpen({ ...open, [s.key]: !isOpen });
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    aria-expanded={!!isOpen}
                    aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${s.label}`}
                    className="-m-1 p-1 rounded hover:bg-slate-100 disabled:hover:bg-transparent"
                  >
                    <svg
                      className={`w-3 h-3 text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''} ${list.length ? '' : 'opacity-30'}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  <span className={`w-2.5 h-2.5 rounded-sm ${s.color}`} />
                  <span>{s.label}</span>
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{list.length}</span>
              </div>
              {isOpen && (
                <ul className="mt-1.5 ml-7 space-y-1">
                  {list.slice(0, PREVIEW).map((t) => (
                    <li key={t.id} className="flex items-center gap-2 text-sm text-slate-700">
                      <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${s.color}`} />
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
                          className="shrink-0 text-xs font-bold text-indigo-600 hover:underline"
                          aria-label={`Open the result report for ${t.testName}`}
                        >
                          Report ↗
                        </a>
                      )}
                    </li>
                  ))}
                  {list.length > PREVIEW && <li className="text-xs text-slate-500">+{list.length - PREVIEW} more in their work list</li>}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
