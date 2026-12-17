import type { PersonSummary, StatusDef } from '@/types/workforce';
import { avatarColor, fmtHours, utilizationWorking } from '@/lib/format';
import { utilizationBand, type BandLimits, type UtilizationRule } from '@/lib/utilization';
import TaskBreakdown from './TaskBreakdown';
import UtilizationTrend from './UtilizationTrend';
import UtilizationTile, { BAND_STYLE } from './UtilizationTile';

interface Props {
  summary: PersonSummary;
  statuses: StatusDef[];
  rule: UtilizationRule;
  bands?: BandLimits;
  onSelect: (s: PersonSummary) => void;
}

/** A compact card: tight spacing and large, bold figures, so many people fit on one screen. */
export default function InspectorCard({ summary, statuses, rule, bands, onSelect }: Props) {
  const { person } = summary;
  const pct = Math.min(100, summary.totalHours ? (summary.assignedHours / summary.totalHours) * 100 : 0);
  const open = () => onSelect(summary);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), open())}
      aria-label={`Open ${person.name}'s work list`}
      className="flex h-[28rem] flex-col bg-white rounded-xl shadow-sm border border-slate-100 p-3.5 cursor-pointer hover:border-indigo-300 hover:shadow-md transition focus:outline-none focus:ring-2 focus:ring-indigo-400"
    >
      {/* The whole card scrolls (an open row can make it taller than the card); "View all" stays pinned below. */}
      <div className="thin-scroll -mr-1.5 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden pr-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-sm text-white font-bold ${avatarColor(person.id)}`}>
            {person.initials}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 text-base leading-tight truncate">{person.name}</h3>
            <p className="text-xs text-indigo-600 font-medium truncate">{person.department}</p>
            <p className="text-sm text-slate-600">
              {summary.activeTests} Active Test{summary.activeTests === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <UtilizationTile percent={summary.utilization} title={utilizationWorking(summary, rule)} bands={bands} />
      </div>

      {summary.tests.length > 0 || summary.otherTasks.length > 0 ? (
        <>
          <div className="mt-2.5">
            <div className="flex justify-between gap-2 text-sm text-slate-600 mb-1" title={utilizationWorking(summary, rule)}>
              <span className="truncate">
                {summary.otherTasks.length ? 'Work time' : 'Test time'}
                {summary.tests.length > 0 && ` · ${summary.testsCounted} test${summary.testsCounted === 1 ? '' : 's'}`}
                {summary.otherTasks.length > 0 && ` · ${summary.otherTasks.length} task${summary.otherTasks.length === 1 ? '' : 's'}`}
              </span>
              <span className="shrink-0 tabular-nums font-medium text-slate-900">
                {fmtHours(summary.assignedHours)} / {fmtHours(summary.totalHours)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full rounded-full ${BAND_STYLE[utilizationBand(summary.utilization, bands)].bar}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
          <TaskBreakdown statuses={statuses} tests={summary.tests} otherTasks={summary.otherTasks} />
        </>
      ) : (
        <p className="mt-2.5 text-sm text-slate-500">No tests in this range</p>
      )}
      {/* At the bottom of the card; below an open row, reached by scrolling the card. */}
      <UtilizationTrend trend={summary.trend} />
      </div>
      {/* Pinned to the card's bottom right: every card has the same height. */}
      <p className="shrink-0 pt-2 text-right text-sm font-medium text-indigo-600">
        View all →
      </p>
    </div>
  );
}
