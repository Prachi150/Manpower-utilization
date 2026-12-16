'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import DateRangePicker, { computePreset, getPeriodicityOptions, type DateRange } from './DateRangePicker';
import { DepartmentFilter, PeopleFilter, WorkFilter, matchesSearch } from './Filters';
import InspectorCard from './InspectorCard';
import KPISection, { type CardFilter } from './KPISection';
import { DataNotices, UnmatchedNames } from './Notices';
import PersonDialog from './PersonDialog';
import SignInNotice from './SignInNotice';
import { useWorkforce } from '@/hooks/useWorkforce';
import { runtimeConfig } from '@/lib/runtimeConfig';
import { WORK_FILTERS, byDepartment, byUtilization, hasWork, totals, type WorkKind } from '@/lib/workforce';
import type { ContactStats } from '@/lib/people';
import type { PersonSummary } from '@/types/workforce';

/** The range the page opens on: today. */
const DEFAULT_PRESET = 'Today';
const defaultRange = (): DateRange => ({ ...computePreset(DEFAULT_PRESET), presetLabel: DEFAULT_PRESET, periodicity: getPeriodicityOptions(DEFAULT_PRESET)[0] });

/** "from 117 contacts · −11 excluded domains · −1 duplicate": why the contact list and the people shown differ. */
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
  return [`from ${s.contacts} contacts`, ...parts].join(' · ');
}

/** "approvals", "assigned tests", "assigned tests or approvals", for the Total Manpower tooltip. */
const workPhrase = (w: readonly WorkKind[]) => w.map((k) => (k === 'tests' ? 'assigned tests' : 'approvals')).join(' or ');

/** The summary cards' filters. */
const CARD_FILTERS: Record<Exclude<CardFilter, null>, (s: PersonSummary) => boolean> = {
  active: hasWork,
  tests: (s) => s.tests.length > 0,
};

export default function ManpowerDashboard() {
  // Set on the client only, so the static HTML never carries the build date.
  const [range, setRange] = useState<DateRange | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is client-only.
    setRange(defaultRange());
  }, []);
  const span = useMemo(() => (range ? { start: range.start.getTime(), end: range.end.getTime() } : null), [range]);
  const data = useWorkforce(span);
  const view = data.view;

  const [search, setSearch] = useState('');
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  // The dashboard opens on Active Manpower: people with work in the range. Total Manpower shows everyone.
  const [cardFilter, setCardFilter] = useState<CardFilter>('active');
  // "Show": the kinds of work people must have to be listed. Assigned tests by default; nothing ticked shows all manpower.
  const [work, setWork] = useState<WorkKind[]>(['tests']);
  // One list sorted by utilization; optionally split into department sections, each sorted the same way.
  const [grouped, setGrouped] = useState(false);
  const [selected, setSelected] = useState<PersonSummary | null>(null);
  const closeBoard = useCallback(() => setSelected(null), []);

  // Show, Department and search filters; the summary cards count these people, so their figures don't change when a card is picked.
  const filteredPeople = useMemo(() => {
    const all = view?.people ?? [];
    return all
      .filter(
        (s) =>
          (!work.length || work.some((k) => WORK_FILTERS[k](s))) &&
          (!departments.length || departments.includes(s.person.department)) &&
          (personIds.length ? personIds.includes(s.person.id) : matchesSearch(s.person, search)),
      )
      .sort(byUtilization);
  }, [view, work, departments, personIds, search]);
  // A picked card narrows the people shown below it.
  const people = useMemo(() => (cardFilter ? filteredPeople.filter(CARD_FILTERS[cardFilter]) : filteredPeople), [filteredPeople, cardFilter]);
  // Department sections (when grouped): departments A–Z, "Not set" last; people keep the utilization order inside each.
  const groups = useMemo(() => {
    const map = new Map<string, PersonSummary[]>();
    for (const s of people) map.set(s.person.department, [...(map.get(s.person.department) ?? []), s]);
    return [...map.entries()].sort(([a], [b]) => byDepartment(a, b));
  }, [people]);
  const kpi = totals(filteredPeople);
  const filtered = !!(search || personIds.length || departments.length || cardFilter || work.length);
  // Only the opening Active Manpower pick (with any Show choice) is set: no one in view has work in the range.
  const noWork = cardFilter === 'active' && !search && !personIds.length && !departments.length;
  const clearFilters = () => {
    setSearch('');
    setPersonIds([]);
    setDepartments([]);
    setCardFilter(null);
    setWork([]);
  };
  const totalHint = work.length && view ? `People with ${workPhrase(work)}: ${kpi.totalPeople} of ${view.people.length} in the lab list` : contactsHint(view?.contactStats);
  const cfg = runtimeConfig();

  return (
    <div className="min-h-screen flex bg-slate-100">
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 flex items-center justify-between gap-3 px-6 py-3 flex-wrap">
          <h1 className="text-base font-semibold text-slate-900">Manpower Utilization</h1>
          {view && data.status !== 'signin' && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              {/* Green: the settings in IOsense user config were reached; red: not (dashboard-config.json applies). */}
              <span
                role="img"
                aria-label={`User config ${view.userConfig.state === 'failed' ? 'not connected' : 'connected'}`}
                title={view.userConfig.message}
                className="inline-flex h-6 w-6 items-center justify-center"
              >
                <span className={`h-2.5 w-2.5 rounded-full ${view.userConfig.state === 'failed' ? 'bg-red-500' : 'bg-emerald-500'} ring-2 ring-white shadow`} />
              </span>
              {/* The Settings page (shift, breaks, standard times, people shown). Same tab, so the IOsense session carries over. */}
              <Link
                href="/settings"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                <svg className="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M10.3 4.3c.4-1.7 2.9-1.7 3.4 0a1.7 1.7 0 002.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 001 2.5c1.8.5 1.8 3 0 3.5a1.7 1.7 0 00-1 2.5c.9 1.6-.9 3.3-2.4 2.4a1.7 1.7 0 00-2.6 1.1c-.5 1.7-3 1.7-3.4 0a1.7 1.7 0 00-2.6-1.1c-1.5.9-3.3-.8-2.4-2.4a1.7 1.7 0 00-1-2.5c-1.8-.5-1.8-3 0-3.5a1.7 1.7 0 001-2.5c-.9-1.6.9-3.3 2.4-2.4a1.7 1.7 0 002.6-1.1z"
                  />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                Settings
              </Link>
              <button onClick={data.reload} disabled={data.isRefreshing} className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {data.isRefreshing ? 'Refreshing…' : 'Refresh'}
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
                <div className="flex flex-1 items-center gap-2 flex-wrap min-w-0">
                  <PeopleFilter people={view.people.map((p) => p.person)} search={search} onSearch={setSearch} selected={personIds} onSelect={setPersonIds} />
                  <WorkFilter selected={work} onChange={setWork} />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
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

              <KPISection
                total={kpi.totalPeople}
                totalHint={totalHint}
                active={kpi.activePeople}
                avgUtil={Math.round(kpi.averageUtilization)}
                bands={view.bands}
                withTests={kpi.peopleWithTests}
                filter={cardFilter}
                onFilter={setCardFilter}
              />

              <div className="mt-4">
                {people.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                    {filtered ? (
                      <>
                        {noWork ? 'No one in this view has tests, approvals or uploads in this range.' : 'No one matches these filters.'}{' '}
                        <button onClick={clearFilters} className="font-medium text-indigo-600 hover:underline">
                          {noWork ? 'Show everyone' : 'Clear filters'}
                        </button>
                      </>
                    ) : (
                      'No people in the IOsense contact list match the lab settings.'
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mb-2 flex items-center justify-end gap-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={grouped}
                        onClick={() => setGrouped(!grouped)}
                        className="flex items-center gap-2 rounded px-1 py-0.5 text-xs font-medium text-slate-700 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                      >
                        <span className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${grouped ? 'bg-slate-900' : 'bg-slate-300'}`} aria-hidden>
                          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ${grouped ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
                        </span>
                        Group by department
                      </button>
                    </div>
                    {grouped ? (
                      <div className="space-y-5">
                        {groups.map(([dept, members]) => (
                          <section key={dept} aria-label={`Department ${dept}`}>
                            <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-slate-800">
                              {dept}
                              <span className="text-xs font-normal text-slate-500">
                                {members.length} {members.length === 1 ? 'person' : 'people'} · {members.filter(hasWork).length} active
                              </span>
                            </h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                              {members.map((s) => (
                                <InspectorCard key={s.person.id} summary={s} statuses={view.statuses} rule={view.utilizationRule} bands={view.bands} onSelect={setSelected} />
                              ))}
                            </div>
                          </section>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        {people.map((s) => (
                          <InspectorCard key={s.person.id} summary={s} statuses={view.statuses} rule={view.utilizationRule} bands={view.bands} onSelect={setSelected} />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
              <UnmatchedNames names={view.unmatched} />
            </>
          ) : null}
        </main>
      </div>

      {selected && view && range && (
        <PersonDialog
          key={`${selected.person.id}|${view.asOf}`}
          summary={view.people.find((p) => p.person.id === selected.person.id) ?? selected}
          statuses={view.statuses}
          rule={view.utilizationRule}
          bands={view.bands}
          pageSize={cfg.taskBoard.pageSize}
          asOf={view.asOf}
          onClose={closeBoard}
        />
      )}
    </div>
  );
}
