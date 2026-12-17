'use client';
import { useEffect, useRef, useState } from 'react';
import type { Person } from '@/types/workforce';
import type { WorkKind } from '@/lib/workforce';
import { avatarColor } from '@/lib/format';
import { norm } from '@/lib/text';

/** Closes a popover on a click outside it. */
function useOutsideClick(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open, close]);
  return ref;
}

export const matchesSearch = (p: Person, q: string) => {
  const v = norm(q);
  return !v || norm(p.name).includes(v) || p.emails.some((e) => e.includes(v));
};

interface PeopleProps {
  people: Person[];
  search: string;
  onSearch: (q: string) => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
}

/** Search by name or email; the dropdown picks specific people. */
export function PeopleFilter({ people, search, onSearch, selected, onSelect }: PeopleProps) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string[]>([]);
  const ref = useOutsideClick(open, () => setOpen(false));
  const show = () => {
    setPending(selected);
    setOpen(true);
  };
  const placeholder =
    selected.length === 0
      ? 'Search by name or email...'
      : selected.length === 1
        ? (people.find((p) => p.id === selected[0])?.name ?? 'Search by name or email...')
        : `${selected.length} people selected`;

  return (
    <div className="relative flex-1 min-w-[240px] max-w-md" ref={ref}>
      <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
      </svg>
      <input
        type="text"
        aria-label="Search inspectors by name or email"
        placeholder={placeholder}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        onFocus={show}
        className="w-full pl-9 pr-9 py-2 bg-white border border-slate-200 rounded-lg shadow-card text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
      />
      <button
        onClick={() => (open ? setOpen(false) : show())}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
        aria-label="Choose inspectors"
      >
        <svg className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-2 bg-white border border-slate-200 rounded-xl shadow-popover z-40 flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-700">Select inspectors</span>
            <button
              onClick={() => {
                setPending([]);
                onSelect([]);
                setOpen(false);
              }}
              className="text-[11px] font-medium text-blue-600 hover:underline"
            >
              Clear all
            </button>
          </div>
          <div className="overflow-auto max-h-64 thin-scroll">
            {people
              .filter((p) => matchesSearch(p, search))
              .map((p) => (
                <label key={p.id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pending.includes(p.id)}
                    onChange={() => setPending((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
                    className="accent-blue-600 w-4 h-4 rounded"
                  />
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-semibold shrink-0 ${avatarColor(p.id)}`}>
                    {p.initials}
                  </span>
                  <span className="text-xs text-slate-700 truncate">{p.name}</span>
                </label>
              ))}
          </div>
          <div className="flex gap-2 px-3 py-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="flex-1 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              onClick={() => {
                onSelect(pending);
                setOpen(false);
              }}
              className="flex-1 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DepartmentProps {
  departments: string[];
  selected: string[];
  onChange: (d: string[]) => void;
}

/** Department (from IOsense contacts; jobTitle or "Not set" when missing). */
export function DepartmentFilter({ departments, selected, onChange }: DepartmentProps) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClick(open, () => setOpen(false));
  const toggle = (d: string) => onChange(selected.includes(d) ? selected.filter((x) => x !== d) : [...selected, d]);
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg shadow-card px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      >
        <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <circle cx="12" cy="8" r="4" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 21a8 8 0 0116 0" />
        </svg>
        <span>{selected.length === 0 ? 'All Departments' : selected.length === 1 ? selected[0] : `${selected.length} Departments`}</span>
        <svg className={`w-3 h-3 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-popover z-40">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-700">Department</span>
            <button onClick={() => onChange([])} className="text-[11px] font-medium text-blue-600 hover:underline">
              Clear all
            </button>
          </div>
          <div className="py-1 max-h-72 overflow-auto thin-scroll">
            {departments.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No departments in this range</p>}
            {departments.map((d) => (
              <label key={d} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-100 cursor-pointer">
                <input type="checkbox" checked={selected.includes(d)} onChange={() => toggle(d)} className="accent-blue-600 w-4 h-4 rounded" />
                <span className="text-xs text-slate-700">{d}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The "Show" filter's options, in display order. */
export const WORK_OPTIONS: { key: WorkKind; label: string; short: string; hint: string }[] = [
  { key: 'tests', label: 'Assigned tests', short: 'Tests', hint: 'Inspecting a test in this date range' },
  { key: 'other', label: 'Other tasks', short: 'other tasks', hint: 'Work logged in the manpower form in this date range' },
  { key: 'approvals', label: 'Approvals', short: 'approvals', hint: 'Approvals waiting on them, or given in this date range' },
];

/** "Assigned tests", "Tests & other tasks", "Tests, other tasks & approvals", or "All manpower" when nothing is ticked. */
export function workLabel(selected: readonly WorkKind[]): string {
  const picked = WORK_OPTIONS.filter((o) => selected.includes(o.key));
  if (picked.length === 0) return 'All manpower';
  if (picked.length === 1) return picked[0].label;
  const parts = picked.map((o, i) => (i === 0 ? o.short[0].toUpperCase() + o.short.slice(1) : o.short));
  return `${parts.slice(0, -1).join(', ')} & ${parts[parts.length - 1]}`;
}

interface WorkProps {
  selected: WorkKind[];
  onChange: (w: WorkKind[]) => void;
}

/** Which people to show by the work they have: assigned tests, other tasks, approvals, or any mix. Nothing ticked shows everyone. */
export function WorkFilter({ selected, onChange }: WorkProps) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClick(open, () => setOpen(false));
  // Kept in display order, so the label reads the same whichever was ticked first.
  const toggle = (k: WorkKind) =>
    onChange(WORK_OPTIONS.map((o) => o.key).filter((key) => (key === k ? !selected.includes(k) : selected.includes(key))));
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg shadow-card px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      >
        <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 5h18M6 12h12M10 19h4" />
        </svg>
        <span className="font-normal text-slate-500">Show:</span>
        <span>{workLabel(selected)}</span>
        <svg className={`w-3 h-3 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-popover z-40">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-700">Show people with</span>
            <button onClick={() => onChange([])} className="text-[11px] font-medium text-blue-600 hover:underline">
              Clear all
            </button>
          </div>
          <div className="py-1">
            {WORK_OPTIONS.map((o) => (
              <label key={o.key} className="flex items-start gap-3 px-3 py-2 hover:bg-slate-100 cursor-pointer">
                <input type="checkbox" checked={selected.includes(o.key)} onChange={() => toggle(o.key)} className="mt-0.5 accent-blue-600 w-4 h-4 rounded" />
                <span>
                  <span className="block text-xs font-medium text-slate-800">{o.label}</span>
                  <span className="block text-[11px] text-slate-500">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500">Nothing ticked shows all manpower.</p>
        </div>
      )}
    </div>
  );
}
