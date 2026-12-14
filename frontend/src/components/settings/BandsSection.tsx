'use client';
import type { DashboardSettings } from '@/lib/dashboardSettings';
import { NumberInput, Section } from './ui';

type Bands = DashboardSettings['utilization']['bands'];

/** The utilization colours: more than green % green, from yellow % up to green % yellow, below yellow % red. */
export default function BandsSection({ bands, onChange }: { bands: Bands; onChange: (b: Bands) => void }) {
  return (
    <Section id="bands" title="Utilization colours">
      <div className="flex flex-wrap items-stretch gap-3 text-sm text-slate-700">
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
          <span aria-hidden className="h-3 w-3 rounded-full bg-emerald-500" />
          <span className="font-semibold text-emerald-800">Green</span> when more than
          <NumberInput label="Green above (%)" value={bands.green} onChange={(green) => onChange({ ...bands, green })} max={1000} className="w-16" suffix="%" />
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-yellow-200 bg-yellow-50 px-3 py-2">
          <span aria-hidden className="h-3 w-3 rounded-full bg-yellow-400" />
          <span className="font-semibold text-yellow-800">Yellow</span> from
          <NumberInput label="Yellow from (%)" value={bands.yellow} onChange={(yellow) => onChange({ ...bands, yellow })} max={1000} className="w-16" suffix="%" />
          <span>to {Number.isFinite(bands.green) ? bands.green : '…'}%</span>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2">
          <span aria-hidden className="h-3 w-3 rounded-full bg-red-500" />
          <span className="font-semibold text-red-700">Red</span> below {Number.isFinite(bands.yellow) ? bands.yellow : '…'}%
        </div>
      </div>
    </Section>
  );
}
