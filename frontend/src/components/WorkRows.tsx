import { ACTIVITY_KINDS } from '@/lib/rtms';
import { fmtDateTime, fmtDay, fmtHours, fmtSpan } from '@/lib/format';
import type { Activity, OtherTask, PendingApproval, Test } from '@/types/workforce';

/* Compact rows for the person popup's list: one line of title, one line of details. */

const DAY = 86_400_000;
const SHORT = Object.fromEntries(ACTIVITY_KINDS.map((k) => [k.key, k.short]));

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

const Row = ({ dot, title, aside, children, tone }: { dot: string; title: string; aside?: string; children: React.ReactNode; tone?: 'amber' }) => (
  <article className={`flex gap-3 px-4 py-2.5 ${tone === 'amber' ? 'bg-amber-50/60' : 'hover:bg-slate-50'}`}>
    <span className={`mt-1.5 w-2 h-2 shrink-0 rounded-full ${dot}`} aria-hidden />
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-slate-900 truncate">{title}</p>
        {aside && <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">{aside}</span>}
      </div>
      <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">{children}</p>
    </div>
  </article>
);

const Sep = () => <span aria-hidden>·</span>;

/** The RTMS test plan number (Test_Plan D0), labelled so it reads as an ID. */
const PlanId = ({ id }: { id: string }) => (
  <>
    <Sep />
    <span>
      Plan ID <span className="font-mono text-[11px] text-slate-600">{id}</span>
    </span>
  </>
);

/** A test: when, which chamber (linked to its IOsense page), type and part. */
export function TestRow({ test, dot, deviceUrl }: { test: Test; dot: string; deviceUrl: string | null }) {
  // "Door gasket (MDS00000303)", or whichever of the two is known.
  const part = test.partName && test.partNumber ? `${test.partName} (${test.partNumber})` : test.partName || test.partNumber;
  return (
    <Row dot={dot} title={test.testName} aside={`Duration ${fmtSpan(test.end - test.start)}`}>
      <span>{when(test)}</span>
      <Sep />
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
        <span>{test.deviceName}</span>
      )}
      {part && (
        <>
          <Sep />
          <span>{part}</span>
        </>
      )}
      {test.planId && <PlanId id={test.planId} />}
      {test.reportUrl && (
        <>
          <Sep />
          <a
            href={test.reportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-600 hover:underline"
            aria-label={`Open the result report for ${test.testName}`}
          >
            Open report ↗
          </a>
        </>
      )}
    </Row>
  );
}

/** Work logged in the manpower form: what, when, how long, and the row's remark. */
export function OtherTaskRow({ task, dot }: { task: OtherTask; dot: string }) {
  return (
    <Row dot={dot} title={task.title} aside={fmtHours(task.hours)}>
      <span>{fmtDateTime(task.at)}</span>
      <Sep />
      <span>Manpower form</span>
      {task.remark && (
        <>
          <Sep />
          <span className="italic">{task.remark}</span>
        </>
      )}
    </Row>
  );
}

/** RTMS work: what kind, at which stage, when; an approval links its report or plan when known. */
export function ActivityRow({ item, dot, url }: { item: Activity; dot: string; url?: string | null }) {
  const what = item.kind === 'planApproval' ? 'plan' : 'report';
  return (
    <Row dot={dot} title={item.title} aside={fmtDateTime(item.at)}>
      <span>{SHORT[item.kind]}</span>
      {item.stage && (
        <>
          <Sep />
          <span>{item.stage}</span>
        </>
      )}
      {item.detail && (
        <>
          <Sep />
          <span className={item.kind.endsWith('Approval') ? 'font-medium text-amber-800' : ''}>{item.detail}</span>
        </>
      )}
      {item.planId && item.planId !== item.title && <PlanId id={item.planId} />}
      {url && (
        <>
          <Sep />
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-600 hover:underline"
            aria-label={`Open the ${what} ${item.title}`}
          >
            Open {what} ↗
          </a>
        </>
      )}
    </Row>
  );
}

/** A plan or report waiting now at this person's stage, and for how long; linked to the plan or report when known. */
export function PendingRow({ item, now, url }: { item: PendingApproval; now: number; url: string | null }) {
  const what = item.kind === 'plan' ? 'plan' : 'report';
  const days = item.since != null ? Math.max(0, Math.floor((now - item.since) / DAY)) : null;
  return (
    <Row dot="bg-amber-500" tone="amber" title={item.title} aside={days ? `${days} day${days === 1 ? '' : 's'}` : undefined}>
      <span className="font-medium text-amber-800">{item.kind === 'plan' ? 'Test plan' : 'Result report'}</span>
      <Sep />
      <span>Stage: {item.stage}</span>
      {item.since != null && (
        <>
          <Sep />
          <span>Waiting since {fmtDay(item.since)}</span>
        </>
      )}
      {item.planId && <PlanId id={item.planId} />}
      {url && (
        <>
          <Sep />
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-600 hover:underline"
            aria-label={`Open the ${what} ${item.title}`}
          >
            Open {what} ↗
          </a>
        </>
      )}
    </Row>
  );
}
