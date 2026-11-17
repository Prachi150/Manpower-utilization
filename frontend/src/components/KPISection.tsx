import { useId } from 'react';

/** Which people the cards show: everyone, people with work in the range, people with approvals waiting, people with tests. */
export type CardFilter = 'active' | 'waiting' | 'tests' | null;

interface Props {
  total: number;
  /** How the contact list became the people shown, e.g. "from 117 contacts · −11 excluded domains". */
  totalHint?: string;
  active: number;
  waiting: number;
  /** People holding at least one waiting approval. */
  waitingPeople: number;
  /** Days the oldest waiting approval has waited, when known. */
  oldestWaitingDays: number | null;
  avgUtil: number;
  /** People with tests in the range (the average is over them). */
  withTests: number;
  filter: CardFilter;
  onFilter: (f: CardFilter) => void;
}

/* Definitions (iosense.md §5–7): Total Manpower = everyone shown (the lab's contact list, after filters); Active Manpower = with a test or
   RTMS work (approval, result upload, plan) in the range; Waiting = approvals sitting at their stage now;
   utilization = time with tests running, averaged over people with tests. Each card filters the people below. */

/** A summary card. Its explanation and what a click does show in a tooltip on hover or keyboard focus. */
function Card({
  label,
  value,
  icon,
  iconBg,
  hint,
  pressed,
  onClick,
  action,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  iconBg: string;
  /** How the figure is made up, e.g. "from 117 contacts · −11 excluded domains". */
  hint: string;
  pressed: boolean;
  onClick: () => void;
  /** What a click does. */
  action: string;
}) {
  const tip = useId();
  return (
    <div className="group relative min-w-0">
      <button
        type="button"
        onClick={onClick}
        aria-pressed={pressed}
        aria-describedby={tip}
        className={`w-full bg-white rounded-2xl shadow-kpi border px-3 py-2.5 flex items-center gap-3 min-w-0 text-left transition hover:shadow-raised focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
          pressed ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200/80 hover:border-slate-300'
        }`}
      >
        <div className={`w-8 h-8 shrink-0 rounded-md flex items-center justify-center ${iconBg}`}>{icon}</div>
        <div className="min-w-0 flex-1 flex items-baseline justify-between gap-2">
          <p className="text-xs text-slate-500 font-medium truncate">{label}</p>
          <p className="text-lg font-bold text-slate-900 leading-tight tabular-nums">{value}</p>
        </div>
      </button>
      <div
        id={tip}
        role="tooltip"
        className="pointer-events-none invisible absolute inset-x-0 top-full z-30 mt-2 rounded-[10px] border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-700 opacity-0 shadow-popover transition-opacity group-hover:visible group-hover:opacity-100 group-has-[:focus-visible]:visible group-has-[:focus-visible]:opacity-100"
      >
        <p>{hint}</p>
        <p className="mt-0.5 text-xs text-slate-500">{action}</p>
      </div>
    </div>
  );
}

export default function KPISection(p: Props) {
  // A click selects that card's people; clicking the selected card (or Total Manpower) shows everyone again.
  const pick = (f: CardFilter) => p.onFilter(p.filter === f ? null : f);
  const pct = p.total ? Math.round((p.active / p.total) * 100) : 0;
  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      <Card
        label="Total Manpower"
        value={p.total}
        hint={p.totalHint ?? 'Everyone in the lab list'}
        action="Click to show everyone, with or without work in this range"
        pressed={p.filter === null}
        onClick={() => p.onFilter(null)}
        iconBg="bg-indigo-50"
        icon={
          <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 0a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        }
      />
      <Card
        label="Active Manpower"
        value={p.active}
        hint={`${pct}% have tests, approvals or uploads in this range`}
        action="Click to show only people with tests, approvals or uploads in this range"
        pressed={p.filter === 'active'}
        onClick={() => pick('active')}
        iconBg="bg-emerald-50"
        icon={
          <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        }
      />
      <Card
        label="Waiting Approvals"
        value={p.waiting}
        hint={
          p.waiting
            ? `held by ${p.waitingPeople} ${p.waitingPeople === 1 ? 'person' : 'people'}${p.oldestWaitingDays ? ` · oldest ${p.oldestWaitingDays} day${p.oldestWaitingDays === 1 ? '' : 's'}` : ''}`
            : 'Nothing waiting'
        }
        action="Click to show only people with approvals waiting on them"
        pressed={p.filter === 'waiting'}
        onClick={() => pick('waiting')}
        iconBg="bg-amber-50"
        icon={
          <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        }
      />
      <Card
        label="Average Utilization"
        value={`${p.avgUtil}%`}
        hint={p.withTests ? `across ${p.withTests} ${p.withTests === 1 ? 'person' : 'people'} with tests` : 'No tests in this range'}
        action="Click to show only people with tests in this range"
        pressed={p.filter === 'tests'}
        onClick={() => pick('tests')}
        iconBg="bg-violet-50"
        icon={
          <svg className="w-5 h-5 text-violet-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8" />
          </svg>
        }
      />
    </div>
  );
}
