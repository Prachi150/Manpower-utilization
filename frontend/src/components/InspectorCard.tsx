import type { PersonSummary, StatusDef } from '@/types/workforce';
import { avatarColor, fmtHours } from '@/lib/format';
import OtherWork from './OtherWork';
import TaskBreakdown from './TaskBreakdown';
import UtilizationTile from './UtilizationTile';

interface Props {
  summary: PersonSummary;
  statuses: StatusDef[];
  onSelect: (s: PersonSummary) => void;
}

/** A compact card: tight spacing and large, bold figures, so many people fit on one screen. */
export default function InspectorCard({ summary, statuses, onSelect }: Props) {
  const { person } = summary;
  const pct = Math.min(100, summary.totalHours ? (summary.assignedHours / summary.totalHours) * 100 : 0);
  const others = summary.activities.length + summary.waiting.length;
  const open = () => onSelect(summary);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), open())}
      aria-label={`Open ${person.name}'s work list`}
      className="bg-white rounded-xl shadow-sm border border-slate-100 p-3.5 cursor-pointer hover:border-indigo-300 hover:shadow-md transition focus:outline-none focus:ring-2 focus:ring-indigo-400"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-sm text-white font-bold ${avatarColor(person.id)}`}>
            {person.initials}
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 text-base leading-tight truncate">{person.name}</h3>
            <p className="text-xs text-indigo-600 font-semibold truncate">{person.department}</p>
            <p className="text-sm font-semibold text-slate-600">
              {summary.activeTests} Active Test{summary.activeTests === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <UtilizationTile percent={summary.utilization} />
      </div>

      {summary.tests.length > 0 ? (
        <>
          <div className="mt-2.5">
            <div className="flex justify-between gap-2 text-sm font-semibold text-slate-600 mb-1">
              <span className="truncate">Hours with tests running</span>
              <span className="shrink-0 tabular-nums text-slate-900">
                {fmtHours(summary.assignedHours)} / {fmtHours(summary.totalHours)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <TaskBreakdown statuses={statuses} tests={summary.tests} />
        </>
      ) : (
        <p className="mt-2.5 text-sm font-semibold text-slate-500">No tests in this range</p>
      )}

      <OtherWork summary={summary} />
      <p className="mt-2 text-sm font-bold text-indigo-600">
        View all work · {summary.tests.length} test{summary.tests.length === 1 ? '' : 's'} · {others} other item{others === 1 ? '' : 's'} →
      </p>
    </div>
  );
}
