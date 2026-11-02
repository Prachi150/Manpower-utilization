import { ACTIVITY_KINDS } from '@/lib/rtms';
import type { PersonSummary } from '@/types/workforce';

/** RTMS work on a card: approvals waiting on the person now, then counts per kind in the range. */
export default function OtherWork({ summary }: { summary: PersonSummary }) {
  const kinds = ACTIVITY_KINDS.filter((k) => summary.activityCounts[k.key]);
  const waiting = summary.waiting.length;
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold text-slate-700 mb-2">Approvals &amp; RTMS work</p>
      {waiting > 0 && (
        <p className="mb-1 flex items-center justify-between rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
          <span>Waiting for their approval</span>
          <span className="font-semibold tabular-nums">{waiting}</span>
        </p>
      )}
      {kinds.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {kinds.map((k) => (
            <li key={k.key} className="flex items-center justify-between py-1.5 text-xs text-slate-700">
              <span>{k.label}</span>
              <span className="font-semibold tabular-nums">{summary.activityCounts[k.key]}</span>
            </li>
          ))}
        </ul>
      ) : (
        !waiting && <p className="text-xs text-slate-500">None in this range</p>
      )}
    </div>
  );
}
