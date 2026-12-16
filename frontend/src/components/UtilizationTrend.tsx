import { fmtPercent } from '@/lib/format';
import type { PersonSummary } from '@/types/workforce';

const weekday = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short' });
const date = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * A person's utilization on each of the last 7 working days, as a small line chart: a 2px line
 * through the days in one colour (not the utilization colours), a dot per day, a dashed line at 100%. Day names
 * under it and the latest value in text, so it never relies on colour alone; hovering a day's
 * column shows its day and value.
 */
export default function UtilizationTrend({ trend }: { trend: PersonSummary['trend'] }) {
  if (!trend.length) return null;
  const top = Math.max(100, ...trend.map((t) => t.percent)) * 1.1;
  const last = trend[trend.length - 1];
  const x = (i: number) => ((i + 0.5) / trend.length) * 100;
  const y = (p: number) => 100 - (Math.max(0, p) / top) * 100;
  return (
    <figure className="mt-auto shrink-0 pt-3" aria-label="Utilization, last 7 working days">
      <figcaption className="flex items-baseline justify-between text-xs text-slate-500">
        <span>Last 7 working days</span>
        <span className="tabular-nums text-slate-700">
          {weekday(last.day)} <span className="font-medium text-slate-900">{fmtPercent(last.percent)}</span>
        </span>
      </figcaption>
      <div className="relative mt-1.5 h-12">
        {/* 100% reference */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-300" style={{ top: `${y(100)}%` }} />
        <svg aria-hidden className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline
            points={trend.map((t, i) => `${x(i)},${y(t.percent)}`).join(' ')}
            fill="none"
            stroke="rgb(99 102 241)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="absolute inset-0 flex" role="list">
          {trend.map((t, i) => {
            const idle = Math.round(t.percent) === 0;
            // Tooltips stay inside the chart: the first opens to the right, the last to the left.
            const tip = i === 0 ? 'left-0' : i === trend.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2';
            return (
              <div key={t.day} role="listitem" aria-label={`${date(t.day)}: ${fmtPercent(t.percent)}`} className="group relative h-full flex-1">
                <span
                  aria-hidden
                  className={`absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${idle ? 'bg-slate-300' : 'bg-indigo-500'}`}
                  style={{ top: `${y(t.percent)}%` }}
                />
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 hidden border-l border-slate-300 group-hover:block" />
                <span className={`pointer-events-none absolute bottom-full ${tip} z-10 mb-1 hidden whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white group-hover:block`}>
                  {date(t.day)} · {fmtPercent(t.percent)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div aria-hidden className="mt-1 flex text-center text-[10px] text-slate-500">
        {trend.map((t) => (
          <span key={t.day} className="flex-1">
            {weekday(t.day)}
          </span>
        ))}
      </div>
    </figure>
  );
}
