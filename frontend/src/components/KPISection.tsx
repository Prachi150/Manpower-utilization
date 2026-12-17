import { useId } from 'react';
import { utilizationBand, type BandLimits } from '@/lib/utilization';
import { BAND_STYLE } from './UtilizationTile';

/** Which people the cards show: everyone, people with work in the range, people with tests. */
export type CardFilter = 'active' | 'tests' | null;

interface Props {
  total: number;
  /** How the contact list became the people shown, e.g. "from 117 contacts · −11 excluded domains". */
  totalHint?: string;
  active: number;
  avgUtil: number;
  /** People with tests or other tasks in the range (the average is over them). */
  withTests: number;
  filter: CardFilter;
  /** Everyone is listed: no card picked and nothing ticked under Show (Total Manpower reads as pressed). */
  everyone: boolean;
  onFilter: (f: CardFilter) => void;
  /** Total Manpower: list everyone (clears the card and the Show filter). */
  onEveryone: () => void;
  bands?: BandLimits;
}

/* Definitions (iosense.md §5–7): Total Manpower = everyone in the lab list (after the Settings pick, department and search; never the Show
   filter or a picked card); Active Manpower = with a test or
   RTMS work (approval, result upload, plan) or other tasks (the manpower form) in the range;
   utilization = (standard test time + other tasks' hours) ÷ productive time (lib/utilization.ts), averaged over people with tests or other tasks. Each card filters the people below. */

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
  valueClass = 'text-slate-900',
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
  /** Colour of the figure. */
  valueClass?: string;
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
          <p className={`text-lg font-bold leading-tight tabular-nums ${valueClass}`}>{value}</p>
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
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card
        label="Total Manpower"
        value={p.total}
        hint={p.totalHint ?? 'Everyone in the lab list'}
        action="Click to show everyone, with or without work in this range"
        pressed={p.everyone}
        onClick={p.onEveryone}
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
        hint={`${pct}% have tests, other tasks, approvals or uploads in this range`}
        action="Click to show only people with tests, other tasks, approvals or uploads in this range"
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
        label="Average Utilization"
        value={`${p.avgUtil}%`}
        valueClass={p.withTests ? BAND_STYLE[utilizationBand(p.avgUtil, p.bands)].text : 'text-slate-900'}
        hint={p.withTests ? `across ${p.withTests} ${p.withTests === 1 ? 'person' : 'people'} with tests or other tasks` : 'No tests or other tasks in this range'}
        action="Click to show only people with tests or other tasks in this range"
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
