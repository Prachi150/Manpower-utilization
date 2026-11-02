'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import DateRangePicker, { type DateRange } from './DateRangePicker';
import { DepartmentFilter, PeopleFilter, matchesSearch } from './Filters';
import InspectorCard from './InspectorCard';
import KPISection from './KPISection';
import { DataNotices, UnmatchedNames } from './Notices';
import PersonDialog from './PersonDialog';
import SignInNotice from './SignInNotice';
import { useWorkforce } from '@/hooks/useWorkforce';
import { fmtTime, rangeLabel } from '@/lib/format';
import { runtimeConfig } from '@/lib/runtimeConfig';
import { hasWork, totals } from '@/lib/workforce';
import type { ContactStats } from '@/lib/people';
import type { PersonSummary } from '@/types/workforce';

const today = (): DateRange => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start, end, presetLabel: 'Today', periodicity: 'Hourly' };
};

/** "of 128 contacts · −10 Faclon/IOsense · −2 duplicates": why the contact list and the people shown differ. */
function contactsHint(s: ContactStats | undefined): string | undefined {
  if (!s) return undefined;
  const parts = [
    [s.leftOut['excluded domain'], 'excluded domains'],
    [s.leftOut['outside included domains'], 'outside included domains'],
    [s.leftOut['excluded contact'], 'excluded contacts'],
    [s.merged, s.merged === 1 ? 'duplicate' : 'duplicates'],
  ]
    .filter(([n]) => n)
    .map(([n, label]) => `−${n} ${label}`);
  return [`${s.people} people from ${s.contacts} contacts`, ...parts].join(' · ');
}

const SIDEBAR = [
  'M3 12l9-9 9 9M5 10v10h14V10',
  'M4 6h16M4 12h16M4 18h16',
  'M9 17v-6h13v6M9 11V5h13v6M3 5h4v14H3z',
  'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
];

export default function ManpowerDashboard() {
  // Set on the client only, so the static HTML never carries the build date.
  const [range, setRange] = useState<DateRange | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is client-only.
    setRange(today());
  }, []);
  const span = useMemo(() => (range ? { start: range.start.getTime(), end: range.end.getTime() } : null), [range]);
  const data = useWorkforce(span);
  const view = data.view;

  const [search, setSearch] = useState('');
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [onlyWithWork, setOnlyWithWork] = useState(false);
  const [selected, setSelected] = useState<PersonSummary | null>(null);
  const closeBoard = useCallback(() => setSelected(null), []);

  const people = useMemo(() => {
    const all = view?.people ?? [];
    return all.filter(
      (s) =>
        (!departments.length || departments.includes(s.person.department)) &&
        (!onlyWithWork || hasWork(s) || s.waiting.length > 0) &&
        (personIds.length ? personIds.includes(s.person.id) : matchesSearch(s.person, search)),
    );
  }, [view, departments, onlyWithWork, personIds, search]);
  // People arrive sorted by department; one section per department.
  const groups = useMemo(() => {
    const map = new Map<string, PersonSummary[]>();
    for (const s of people) map.set(s.person.department, [...(map.get(s.person.department) ?? []), s]);
    return [...map.entries()];
  }, [people]);
  const kpi = totals(people);
  const filtered = !!(search || personIds.length || departments.length || onlyWithWork);
  const clearFilters = () => {
    setSearch('');
    setPersonIds([]);
    setDepartments([]);
    setOnlyWithWork(false);
  };
  const cfg = runtimeConfig();

  return (
    <div className="min-h-screen flex bg-slate-100">
      <aside className="w-14 bg-slate-900 flex flex-col items-center py-4 gap-1" aria-hidden>
        <div className="w-9 h-9 rounded-md bg-indigo-500 flex items-center justify-center text-white font-bold mb-3">M</div>
        {SIDEBAR.map((d, i) => (
          <span key={d} className={`w-10 h-10 rounded-md flex items-center justify-center ${i === 2 ? 'bg-slate-700 text-white' : 'text-slate-500'}`}>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d={d} />
            </svg>
          </span>
        ))}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 flex items-center justify-between gap-3 px-6 py-3 flex-wrap">
          <h1 className="text-base font-semibold text-slate-900">Workload Management Dashboard</h1>
          {view && data.status !== 'signin' && (
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                IOsense live
              </span>
              <span>Updated {fmtTime(view.asOf)}</span>
              <button onClick={data.reload} disabled={data.isRefreshing} className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {data.isRefreshing ? 'Refreshing…' : 'Refresh'}
              </button>
              <button onClick={data.signOut} className="font-medium text-slate-600 hover:text-slate-900">
                Sign out
              </button>
            </div>
          )}
        </header>
        {/* Keeps the current view while a new range loads. */}
        <div className="h-0.5 bg-transparent" aria-hidden>
          {data.isRefreshing && <div className="h-full w-1/3 animate-pulse bg-indigo-500" />}
        </div>

        <main className="flex-1 p-6 overflow-auto" aria-busy={data.isRefreshing || data.isInitialLoad}>
          {data.status === 'signin' ? (
            <SignInNotice reason={data.error} portalUrl={cfg.iosenseOrganisation} />
          ) : data.isInitialLoad || !range ? (
            <p className="text-slate-500 text-sm">Loading from IOsense…</p>
          ) : data.status === 'error' && !view ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p>{data.error}</p>
              <button onClick={data.reload} className="mt-3 rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800">
                Try again
              </button>
            </div>
          ) : view ? (
            <>
              <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
                <PeopleFilter people={view.people.map((p) => p.person)} search={search} onSearch={setSearch} selected={personIds} onSelect={setPersonIds} />
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={onlyWithWork} onChange={(e) => setOnlyWithWork(e.target.checked)} className="accent-indigo-600 w-4 h-4" />
                    Only people with work
                  </label>
                  <DateRangePicker value={range} onChange={setRange} />
                  <DepartmentFilter departments={view.departments} selected={departments} onChange={setDepartments} />
                </div>
              </div>

              {data.status === 'error' && (
                <div role="alert" className="mb-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
                  <span>This range could not be loaded: {data.error} The figures below are from the previous load.</span>
                  <button onClick={data.reload} className="ml-auto font-medium underline">
                    Try again
                  </button>
                </div>
              )}
              <DataNotices notices={view.notices} />
              <UnmatchedNames names={view.unmatched} />

              <KPISection total={kpi.totalPeople} totalHint={contactsHint(view.contactStats)} active={kpi.activePeople} waiting={kpi.waitingApprovals} avgUtil={Math.round(kpi.averageUtilization)} />

              <div className="mt-4">
                {people.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                    {filtered ? (
                      <>
                        No one matches these filters.{' '}
                        <button onClick={clearFilters} className="font-medium text-indigo-600 hover:underline">
                          Clear filters
                        </button>
                      </>
                    ) : (
                      'No people in the IOsense contact list match the lab settings.'
                    )}
                  </div>
                ) : (
                  <div className="space-y-6">
                    {groups.map(([dept, members]) => (
                      <section key={dept} aria-label={`Department ${dept}`}>
                        <h2 className="mb-3 flex items-baseline gap-2 text-sm font-semibold text-slate-800">
                          {dept}
                          <span className="text-xs font-normal text-slate-500">
                            {members.length} {members.length === 1 ? 'person' : 'people'} · {members.filter(hasWork).length} active
                          </span>
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {members.map((s) => (
                            <InspectorCard key={s.person.id} summary={s} statuses={view.statuses} onSelect={setSelected} />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </main>
      </div>

      {selected && view && range && (
        <PersonDialog
          key={`${selected.person.id}|${view.asOf}`}
          summary={view.people.find((p) => p.person.id === selected.person.id) ?? selected}
          statuses={view.statuses}
          rangeLabel={rangeLabel(range)}
          pageSize={cfg.taskBoard.pageSize}
          asOf={view.asOf}
          onClose={closeBoard}
        />
      )}
    </div>
  );
}
