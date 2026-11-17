'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import DateRangePicker, { type DateRange } from './DateRangePicker';
import { DepartmentFilter, PeopleFilter, matchesSearch } from './Filters';
import InspectorCard from './InspectorCard';
import KPISection, { type CardFilter } from './KPISection';
import { DataNotices, UnmatchedNames } from './Notices';
import PersonDialog from './PersonDialog';
import SignInNotice from './SignInNotice';
import { useWorkforce } from '@/hooks/useWorkforce';
import { rangeLabel } from '@/lib/format';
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

const DAY = 86_400_000;

/** The summary cards' filters. */
const CARD_FILTERS: Record<Exclude<CardFilter, null>, (s: PersonSummary) => boolean> = {
  active: hasWork,
  waiting: (s) => s.waiting.length > 0,
  tests: (s) => s.tests.length > 0,
};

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
  // The dashboard opens on Active People: people with work in the range. Total People shows everyone.
  const [cardFilter, setCardFilter] = useState<CardFilter>('active');
  // Department sections are accordions: all open at first.
  const [collapsedDepts, setCollapsedDepts] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<PersonSummary | null>(null);
  const closeBoard = useCallback(() => setSelected(null), []);

  // Department and search filters; the summary cards count these people, so their figures don't change when a card is picked.
  const filteredPeople = useMemo(() => {
    const all = view?.people ?? [];
    return all.filter(
      (s) =>
        (!departments.length || departments.includes(s.person.department)) &&
        (personIds.length ? personIds.includes(s.person.id) : matchesSearch(s.person, search)),
    );
  }, [view, departments, personIds, search]);
  // A picked card narrows the people shown below it.
  const people = useMemo(() => (cardFilter ? filteredPeople.filter(CARD_FILTERS[cardFilter]) : filteredPeople), [filteredPeople, cardFilter]);
  // People arrive sorted by department; one section per department.
  const groups = useMemo(() => {
    const map = new Map<string, PersonSummary[]>();
    for (const s of people) map.set(s.person.department, [...(map.get(s.person.department) ?? []), s]);
    return [...map.entries()];
  }, [people]);
  const kpi = totals(filteredPeople);
  const filtered = !!(search || personIds.length || departments.length || cardFilter);
  // Only the opening Active People pick is set: the range has no work in it.
  const noWork = cardFilter === 'active' && !search && !personIds.length && !departments.length;
  const clearFilters = () => {
    setSearch('');
    setPersonIds([]);
    setDepartments([]);
    setCardFilter(null);
  };
  const cfg = runtimeConfig();

  return (
    <div className="min-h-screen flex bg-slate-100">
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 flex items-center justify-between gap-3 px-6 py-3 flex-wrap">
          <h1 className="text-base font-semibold text-slate-900">Workload Management Dashboard</h1>
          {view && data.status !== 'signin' && (
            <div className="flex items-center gap-3 text-xs text-slate-500">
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
                <PeopleFilter people={view.people.map((p) => p.person)} search={search} onSearch={setSearch} selected={personIds} onSelect={setPersonIds} />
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
                totalHint={contactsHint(view.contactStats)}
                active={kpi.activePeople}
                waiting={kpi.waitingApprovals}
                waitingPeople={kpi.waitingPeople}
                oldestWaitingDays={kpi.oldestWaitingSince != null ? Math.floor((view.asOf - kpi.oldestWaitingSince) / DAY) : null}
                avgUtil={Math.round(kpi.averageUtilization)}
                withTests={kpi.peopleWithTests}
                filter={cardFilter}
                onFilter={setCardFilter}
              />

              <div className="mt-4">
                {people.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                    {filtered ? (
                      <>
                        {noWork ? 'No one has tests, approvals or uploads in this range.' : 'No one matches these filters.'}{' '}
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
                    {groups.length > 1 && (
                      <div className="mb-1 flex justify-end">
                        {groups.every(([dept]) => collapsedDepts[dept]) ? (
                          <button type="button" onClick={() => setCollapsedDepts({})} className="text-xs font-medium text-indigo-600 hover:underline">
                            Expand all
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCollapsedDepts(Object.fromEntries(groups.map(([dept]) => [dept, true])))}
                            className="text-xs font-medium text-indigo-600 hover:underline"
                          >
                            Collapse all
                          </button>
                        )}
                      </div>
                    )}
                    <div className="space-y-4">
                      {groups.map(([dept, members]) => {
                        const open = !collapsedDepts[dept];
                        return (
                          <section key={dept} aria-label={`Department ${dept}`}>
                            <h2 className="mb-2">
                              <button
                                type="button"
                                onClick={() => setCollapsedDepts({ ...collapsedDepts, [dept]: open })}
                                aria-expanded={open}
                                className="-ml-1 flex items-baseline gap-2 rounded px-1 py-0.5 text-sm font-semibold text-slate-800 hover:bg-slate-200/60"
                              >
                                <svg
                                  className={`w-3.5 h-3.5 self-center text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  viewBox="0 0 24 24"
                                  aria-hidden
                                >
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                </svg>
                                {dept}
                                <span className="text-xs font-normal text-slate-500">
                                  {members.length} {members.length === 1 ? 'person' : 'people'} · {members.filter(hasWork).length} active
                                </span>
                              </button>
                            </h2>
                            {open && (
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {members.map((s) => (
                                  <InspectorCard key={s.person.id} summary={s} statuses={view.statuses} onSelect={setSelected} />
                                ))}
                              </div>
                            )}
                          </section>
                        );
                      })}
                    </div>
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
          rangeLabel={rangeLabel(range)}
          pageSize={cfg.taskBoard.pageSize}
          asOf={view.asOf}
          onClose={closeBoard}
        />
      )}
    </div>
  );
}
