import { ACTIVITY_KINDS } from '@/lib/rtms';
import type { PersonSummary } from '@/types/workforce';

/** Approval kinds the card counts; uploads and plan requests are listed in the person's popup. */
const APPROVALS = ACTIVITY_KINDS.filter((k) => k.key === 'planApproval' || k.key === 'resultApproval');

/** Approvals on a card: those waiting on the person now, then approvals given in the range. */
export default function OtherWork({ summary }: { summary: PersonSummary }) {
  const kinds = APPROVALS.filter((k) => summary.activityCounts[k.key]);
  const waiting = summary.waiting.length;
  return (
    <div className="mt-2.5">
      <p className="text-sm font-bold text-slate-800 mb-1">Approvals</p>
      {waiting > 0 && (
        <p className="mb-0.5 flex items-center justify-between rounded-md bg-amber-50 px-2 py-1 text-sm font-semibold text-amber-900">
          <span>Waiting for their approval</span>
          <span className="font-bold tabular-nums">{waiting}</span>
        </p>
      )}
      {kinds.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {kinds.map((k) => (
            <li key={k.key} className="flex items-center justify-between py-1 text-sm font-semibold text-slate-700">
              <span>{k.label}</span>
              <span className="font-bold text-slate-900 tabular-nums">{summary.activityCounts[k.key]}</span>
            </li>
          ))}
        </ul>
      ) : (
        !waiting && <p className="text-sm font-semibold text-slate-500">None in this range</p>
      )}
    </div>
  );
}
