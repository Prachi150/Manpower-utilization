'use client';
import { useRef } from 'react';
import { DEFAULT_ENTRY_NAME, rowTotal, type DashboardSettings } from '@/lib/dashboardSettings';
import { STEP_KEYS, type StandardTime, type TestSteps } from '@/lib/utilization';
import { NumberInput, Section } from './ui';

type Util = DashboardSettings['utilization'];

/** The Time Calculation sheet's step columns, in its order. */
const STEP_LABELS: Record<keyof TestSteps, string> = {
  preparation: 'Sample prep',
  setupLoading: 'Setup & loading',
  monitoring: 'Monitoring',
  unloading: 'Unloading',
  measurement: 'Measurement & inspection',
  analysis: 'Result analysis',
  report: 'Report',
  upload: 'Upload',
};

/** A new row starts from the sheet's shared columns; LG fills in the name, match words and prep. */
const NEW_ROW: StandardTime = {
  test: '',
  match: [],
  steps: { preparation: 5, setupLoading: 10, monitoring: 30, unloading: 10, measurement: 12, analysis: 10, report: 15, upload: 5 },
};

const inputBase = 'rounded-md border px-2 py-1 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200';
const total = (steps: TestSteps, base: number) =>
  STEP_KEYS.every((k) => Number.isFinite(steps[k])) ? `${Math.round(rowTotal({ test: '', match: [], steps }, base) * 10) / 10}` : '—';

/**
 * The Time Calculation sheet as an editable table: each test's step minutes for the base samples,
 * and the words that tie an RTMS test name to it. The first row is the default entry ("Other tests"):
 * its own times, for every test whose name matches no row. Matching tries the rows in their saved
 * order (the sheet's, which puts specific rows such as Heat & Cold before Cold Resistance; new
 * tests go last).
 */
export default function StandardTimesSection({ util, onChange }: { util: Util; onChange: (u: Util) => void }) {
  const rows = util.standardTimes;
  /** The table's own scroll box, so 24+ tests don't stretch the page (like the People list). */
  const box = useRef<HTMLDivElement>(null);
  const setRows = (standardTimes: StandardTime[]) => onChange({ ...util, standardTimes });
  const setRow = (i: number, row: StandardTime) => setRows(rows.map((r, j) => (j === i ? row : r)));
  const steps = (values: TestSteps, name: string, set: (s: TestSteps) => void) =>
    STEP_KEYS.map((k) => (
      <td key={k} className="px-1.5 py-1.5 text-right">
        <NumberInput label={`${name} ${STEP_LABELS[k]}`} value={values[k]} onChange={(v) => set({ ...values, [k]: v })} max={1440} step={0.1} className="w-16 text-right" />
      </td>
    ));

  return (
    <Section
      id="standard-times"
      title="Standard times (Time Calculation sheet)"
      aside={
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          Samples per standard time
          <NumberInput label="Samples per standard time" value={util.baseSamples} onChange={(baseSamples) => onChange({ ...util, baseSamples })} min={1} max={1000} className="w-16" />
        </label>
      }
    >
      <div ref={box} className="thin-scroll max-h-[28rem] overflow-auto rounded-xl border border-slate-200" aria-label="Standard times, scrollable">
        <table className="w-full min-w-[1100px] text-sm" aria-label="Standard times">
          {/* Headings stay in view while the rows scroll. */}
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold text-slate-600 shadow-[0_1px_0_rgb(226_232_240)]">
            <tr>
              <th className="px-2 py-2 text-left">Test</th>
              <th
                className="px-2 py-2 text-left"
                title="Comma-separated words that tie an RTMS test name to this row, matched at the start of a word (“burst” matches “Bursting Pressure Test”)."
              >
                Match words
              </th>
              {STEP_KEYS.map((k) => (
                <th
                  key={k}
                  className={`w-20 px-1.5 py-2 text-right ${k === 'monitoring' ? 'text-indigo-700' : ''}`}
                  title={k === 'monitoring' ? 'Stays the same whatever the number of samples' : `Minutes for ${util.baseSamples} samples; above that it grows per sample`}
                >
                  {STEP_LABELS[k]}
                </th>
              ))}
              <th className="w-20 px-2 py-2 text-right">Total ({util.baseSamples})</th>
              <th className="w-10 px-2 py-2" aria-label="Remove" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {/* The default entry: not a sheet row, never matched by name, cannot be removed. */}
            <tr className="bg-indigo-50/70" aria-label="Default for tests not listed">
              <td className="px-2 py-1.5">
                <span className="flex items-center gap-2 px-2 py-1">
                  <span className="text-sm font-bold text-slate-900">{DEFAULT_ENTRY_NAME}</span>
                  <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">Default</span>
                </span>
              </td>
              <td className="px-2 py-1.5 text-sm text-indigo-900">Any test that matches no row below</td>
              {steps(util.defaultSteps, 'Default', (defaultSteps) => onChange({ ...util, defaultSteps }))}
              <td className="px-2 py-1.5 text-right font-bold tabular-nums text-slate-900" aria-label="Default total">
                {total(util.defaultSteps, util.baseSamples)}
              </td>
              <td />
            </tr>
            {rows.map((r, i) => (
              <tr key={i} className="hover:bg-slate-50">
                <td className="px-2 py-1.5">
                  <input
                    type="text"
                    aria-label={`Test ${i + 1} name`}
                    value={r.test}
                    onChange={(e) => setRow(i, { ...r, test: e.target.value })}
                    className={`w-full min-w-[11rem] font-semibold ${inputBase} ${r.test.trim() ? 'border-slate-300 text-slate-900' : 'border-red-400 bg-red-50 text-red-900'}`}
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="text"
                    aria-label={`Test ${i + 1} match words`}
                    value={r.match.join(', ')}
                    onChange={(e) => setRow(i, { ...r, match: e.target.value.split(',').map((m) => m.trimStart()) })}
                    placeholder="e.g. tensile, yield strength"
                    className={`w-full min-w-[14rem] ${inputBase} ${r.match.some((m) => m.trim()) ? 'border-slate-300 text-slate-700' : 'border-red-400 bg-red-50 text-red-900'}`}
                  />
                </td>
                {steps(r.steps, r.test || `Row ${i + 1}`, (s) => setRow(i, { ...r, steps: s }))}
                <td className="px-2 py-1.5 text-right font-bold tabular-nums text-slate-900" aria-label={`${r.test || `Row ${i + 1}`} total`}>
                  {total(r.steps, util.baseSamples)}
                </td>
                <td className="px-2 py-1.5 text-center">
                  <button
                    type="button"
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    aria-label={`Remove ${r.test || `row ${i + 1}`}`}
                    className="rounded-md px-2 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setRows([...rows, { ...NEW_ROW, steps: { ...NEW_ROW.steps } }]);
            // Show the new row at the bottom of the scroll box.
            requestAnimationFrame(() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }));
          }}
          className="rounded-md border border-dashed border-slate-300 px-3 py-1.5 text-sm font-semibold text-indigo-600 hover:bg-indigo-50"
        >
          + Add test
        </button>
        <span className="text-sm text-slate-500">{rows.length} tests + default</span>
      </div>
    </Section>
  );
}
