'use client';
import { useMemo, useState } from 'react';
import type { DashboardSettings } from '@/lib/dashboardSettings';
import { norm } from '@/lib/text';
import { byDepartment } from '@/lib/workforce';
import type { Person } from '@/types/workforce';
import { Section } from './ui';

type People = DashboardSettings['people'];

/**
 * Who the dashboard shows: everyone in the lab list, or only the people ticked here. The list is
 * the lab's IOsense contacts, built as the dashboard builds them (duplicates merged, Faclon staff
 * left out); a person is stored by their primary contact ID.
 */
export default function PeopleSection({ value, onChange, people, error }: { value: People; onChange: (p: People) => void; people: Person[]; error: string | null }) {
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const selected = useMemo(() => new Set(value.contactIds), [value.contactIds]);
  const departments = useMemo(() => [...new Set(people.map((p) => p.department))].sort(byDepartment), [people]);
  const known = useMemo(() => new Set(people.map((p) => p.id)), [people]);
  const missing = value.contactIds.filter((id) => !known.has(id));
  const shown = useMemo(() => {
    const q = norm(query);
    return people
      .filter((p) => (!department || p.department === department) && (!q || norm(p.name).includes(q) || p.emails.some((e) => e.includes(q))))
      .sort((a, b) => byDepartment(a.department, b.department) || a.name.localeCompare(b.name));
  }, [people, query, department]);
  const groups = useMemo(() => {
    const m = new Map<string, Person[]>();
    for (const p of shown) m.set(p.department, [...(m.get(p.department) ?? []), p]);
    return [...m.entries()];
  }, [shown]);

  const setIds = (ids: Iterable<string>) => onChange({ ...value, contactIds: [...new Set(ids)] });
  const toggle = (id: string) => setIds(selected.has(id) ? value.contactIds.filter((x) => x !== id) : [...value.contactIds, id]);
  const pickedHere = shown.filter((p) => selected.has(p.id)).length;
  const selectMode = value.mode === 'selected';

  return (
    <Section
      id="people"
      title="People shown on the dashboard"
      aside={
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800" aria-label="People shown">
          {selectMode ? `${value.contactIds.length} selected` : `Everyone (${people.length})`}
        </span>
      }
    >
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Who is shown">
        {(
          [
            ['all', 'Everyone in the lab list'],
            ['selected', 'Only the people I pick'],
          ] as const
        ).map(([mode, label]) => (
          <label
            key={mode}
            className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2 ${value.mode === mode ? 'border-indigo-400 bg-indigo-50 ring-1 ring-indigo-300' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
          >
            <input type="radio" name="people-mode" className="accent-indigo-600" checked={value.mode === mode} onChange={() => onChange({ ...value, mode })} />
            <span className="text-sm font-bold text-slate-900">{label}</span>
          </label>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          The contact list could not be loaded ({error}), so people cannot be picked now. The other settings can still be saved.
        </p>
      )}

      {selectMode && !error && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Search people"
              placeholder="Search by name or email…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-72 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            <select
              aria-label="Department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIds([...value.contactIds, ...shown.map((p) => p.id)])}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Select all shown ({shown.length})
            </button>
            <button
              type="button"
              onClick={() => {
                const drop = new Set(shown.map((p) => p.id));
                setIds(value.contactIds.filter((id) => !drop.has(id)));
              }}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear shown
            </button>
            <span className="text-sm text-slate-500">
              {pickedHere} of {shown.length} shown are ticked
            </span>
          </div>

          {missing.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {missing.length} saved {missing.length === 1 ? 'person is' : 'people are'} no longer in the contact list.
              <button type="button" onClick={() => setIds(value.contactIds.filter((id) => known.has(id)))} className="font-semibold text-amber-900 underline">
                Remove {missing.length === 1 ? 'them' : 'them all'}
              </button>
            </p>
          )}

          <div className="mt-3 max-h-[28rem] overflow-y-auto rounded-xl border border-slate-200 thin-scroll" aria-label="People">
            {groups.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">No one matches.</p>}
            {groups.map(([dept, list]) => (
              <div key={dept}>
                <p className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
                  {dept} <span className="font-semibold text-slate-500">· {list.filter((p) => selected.has(p.id)).length} of {list.length}</span>
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((p) => (
                    <li key={p.id}>
                      <label className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 ${selected.has(p.id) ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                        <input type="checkbox" className="accent-indigo-600" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={p.name} />
                        <span className="min-w-0">
                          <span className="block truncate">{p.name}</span>
                          {p.emails[0] && <span className="block truncate text-xs font-normal text-slate-500">{p.emails[0]}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}
