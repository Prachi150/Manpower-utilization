import { fmtPercent } from '@/lib/format';
import { utilizationBand, type UtilizationBand } from '@/lib/utilization';

/** LG's colour logic: more than 80% green, 60–80% yellow, less than 60% red. Also used for the card bar and the legend. */
export const BAND_STYLE: Record<UtilizationBand, { tile: string; fill: string; text: string; bar: string; label: string }> = {
  green: { tile: 'border-emerald-300 bg-emerald-50', fill: 'border-emerald-400/70 bg-emerald-200', text: 'text-emerald-800', bar: 'bg-emerald-500', label: 'More than 80%' },
  yellow: { tile: 'border-yellow-300 bg-yellow-50', fill: 'border-yellow-400/70 bg-yellow-200', text: 'text-yellow-800', bar: 'bg-yellow-400', label: '60–80%' },
  red: { tile: 'border-red-300 bg-red-50', fill: 'border-red-400/70 bg-red-200', text: 'text-red-700', bar: 'bg-red-500', label: 'Less than 60%' },
};

/**
 * A person's utilization as a square tile, coloured by LG's bands (BAND_STYLE).
 * A tint rises from the bottom to the percentage, like a level gauge, so 18% and 90% read apart at a glance.
 * At 0% (no test started in the range) the tile goes neutral. Above 100% (more standard test time than
 * productive time) the tile is full and the figure shows the real percentage.
 */
export default function UtilizationTile({ percent, title }: { percent: number; title?: string }) {
  const level = Math.max(0, Math.min(100, percent));
  const idle = Math.round(level) === 0;
  const band = BAND_STYLE[utilizationBand(percent)];
  const text = idle ? 'text-slate-500' : band.text;
  return (
    <div
      title={title}
      data-band={idle ? 'none' : utilizationBand(percent)}
      className={`relative w-16 h-16 shrink-0 overflow-hidden rounded-xl border flex flex-col items-center justify-center ${
        idle ? 'border-slate-200 bg-slate-50' : band.tile
      }`}
    >
      {!idle && <div aria-hidden className={`absolute inset-x-0 bottom-0 border-t ${band.fill}`} style={{ height: `${level}%` }} />}
      <p className={`relative text-xl font-extrabold leading-none tabular-nums ${text}`}>{fmtPercent(Math.max(0, percent))}</p>
      <p className={`relative mt-1 text-[10px] font-bold ${text}`}>Utilization</p>
    </div>
  );
}

/** The colour key: "● More than 80% ● 60–80% ● Less than 60%". */
export function BandLegend() {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="Utilization colours">
      {(['green', 'yellow', 'red'] as const).map((b) => (
        <span key={b} className="inline-flex items-center gap-1">
          <span aria-hidden className={`w-2.5 h-2.5 rounded-full ${BAND_STYLE[b].bar}`} />
          {BAND_STYLE[b].label}
        </span>
      ))}
    </span>
  );
}
