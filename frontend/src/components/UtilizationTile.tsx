import { fmtPercent } from '@/lib/format';

/**
 * A person's utilization as a square tile in the Testing hue (COLOR_PALETTE.md: blue-50 / blue-700 / blue-200).
 * A tint rises from the bottom to the percentage, like a level gauge, so 18% and 90% read apart at a glance.
 * At 0% the tile goes neutral, so people with test time stand out.
 */
export default function UtilizationTile({ percent }: { percent: number }) {
  const level = Math.max(0, Math.min(100, percent));
  const idle = Math.round(level) === 0;
  return (
    <div
      className={`relative w-[72px] h-[72px] shrink-0 overflow-hidden rounded-xl border flex flex-col items-center justify-center ${
        idle ? 'border-slate-200 bg-slate-50' : 'border-blue-200 bg-blue-50'
      }`}
    >
      {!idle && <div aria-hidden className="absolute inset-x-0 bottom-0 border-t border-blue-300/70 bg-blue-100" style={{ height: `${level}%` }} />}
      <p className={`relative text-xl font-bold leading-none tabular-nums ${idle ? 'text-slate-500' : 'text-blue-700'}`}>{fmtPercent(level)}</p>
      <p className={`relative mt-1 text-[10px] font-semibold ${idle ? 'text-slate-500' : 'text-blue-700'}`}>Utilization</p>
    </div>
  );
}
