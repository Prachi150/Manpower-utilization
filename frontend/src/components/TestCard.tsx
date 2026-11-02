import type { StatusDef, Test } from '@/types/workforce';
import { fmtDateTime, fmtSpan } from '@/lib/format';

/** When the test runs, worded for where it is now. */
function when(t: Test): string {
  switch (t.status) {
    case 'scheduled':
      return `Starts ${fmtDateTime(t.start)} · ends ${fmtDateTime(t.end)}`;
    case 'inProgress':
      return `Started ${fmtDateTime(t.start)} · ends ${fmtDateTime(t.end)}`;
    default:
      return `${fmtDateTime(t.start)} → ${fmtDateTime(t.end)}`;
  }
}

const Icon = ({ d, className = 'w-3.5 h-3.5' }: { d: string; className?: string }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);
const CALENDAR = 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z';
const CHIP = 'M9 3v2m6-2v2M9 19v2m6-2v2M3 9h2m-2 6h2m14-6h2m-2 6h2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z';

interface Props {
  test: Test;
  status: StatusDef;
  /** The device's IOsense page, or null when none is configured. */
  deviceUrl: string | null;
}

export default function TestCard({ test, status, deviceUrl }: Props) {
  const part = [test.partName, test.partNumber].filter(Boolean).join(' · ');
  return (
    <article className="bg-white rounded-lg border border-slate-200 shadow-sm p-3">
      <p className="text-sm font-medium leading-snug text-slate-900">{test.testName}</p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
          <span className={`w-2 h-2 rounded-full ${status.color}`} />
          {status.label}
        </span>
        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{test.testType}</span>
        {test.productCategory && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{test.productCategory}</span>}
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-xs">
        <Icon d={CHIP} className="w-3.5 h-3.5 text-slate-400" />
        {deviceUrl ? (
          <a
            href={deviceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-600 hover:underline"
            aria-label={`Open ${test.deviceName} in IOsense`}
          >
            {test.deviceName} ↗
          </a>
        ) : (
          <span className="text-slate-700">{test.deviceName}</span>
        )}
      </div>

      {(part || test.supplier) && (
        <p className="mt-1 text-xs text-slate-500">
          {part}
          {part && test.supplier ? ' — ' : ''}
          {test.supplier}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600">
          <Icon d={CALENDAR} className="w-3 h-3" />
          {when(test)}
        </span>
        <span className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600">{fmtSpan(test.end - test.start)}</span>
        {test.sampleQuantity != null && (
          <span className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600">
            {test.sampleQuantity} sample{test.sampleQuantity === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {test.planId && <p className="mt-2 text-[10px] font-mono text-slate-400">{test.planId}</p>}
    </article>
  );
}
