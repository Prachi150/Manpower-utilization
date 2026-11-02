import type { PersonSummary, StatusDef } from '@/types/workforce';
import { avatarColor, fmtHours, fmtPercent } from '@/lib/format';
import OtherWork from './OtherWork';
import TaskBreakdown from './TaskBreakdown';

interface Props {
  summary: PersonSummary;
  statuses: StatusDef[];
  onSelect: (s: PersonSummary) => void;
}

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
      className="bg-white rounded-xl shadow-sm border border-slate-100 p-5 cursor-pointer hover:border-indigo-300 hover:shadow-md transition focus:outline-none focus:ring-2 focus:ring-indigo-400"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-white font-semibold ${avatarColor(person.id)}`}>
            {person.initials}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 text-sm truncate">{person.name}</h3>
            <p className="text-[10px] text-indigo-600 font-medium">{person.department}</p>
            <p className="text-xs text-slate-500">
              {summary.activeTests} Active Test{summary.activeTests === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xl font-bold text-slate-900 leading-none">{fmtPercent(summary.utilization)}</p>
          <p className="text-[10px] text-slate-500 mt-1">time with tests running</p>
        </div>
      </div>

      {summary.tests.length > 0 ? (
        <>
          <div className="mt-4">
            <div className="flex justify-between text-xs text-slate-500 mb-1">
              <span>Hours with tests running</span>
              <span className="tabular-nums">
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
        <p className="mt-4 text-xs text-slate-500">No tests in this range</p>
      )}

      <OtherWork summary={summary} />
      <p className="mt-3 text-xs font-medium text-indigo-600">
        View all work · {summary.tests.length} test{summary.tests.length === 1 ? '' : 's'} · {others} other item{others === 1 ? '' : 's'} →
      </p>
    </div>
  );
}
