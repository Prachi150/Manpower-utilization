'use client';
import { breakTotal, productiveMinutes, shiftLength, type DashboardSettings } from '@/lib/dashboardSettings';
import { DAY_NAMES, NumberInput, Section, fmtDuration } from './ui';

type Shift = DashboardSettings['shift'];

/** Shift times, the breaks taken off it (lunch, tea, meeting…), and the working days. */
export default function ShiftSection({ shift, onChange }: { shift: Shift; onChange: (s: Shift) => void }) {
  const length = shiftLength(shift.start, shift.end);
  const breaks = breakTotal(shift.breaks);
  const productive = productiveMinutes(shift);
  const overnight = length != null && shift.end <= shift.start;
  const setBreak = (i: number, patch: Partial<Shift['breaks'][number]>) => onChange({ ...shift, breaks: shift.breaks.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const toggleDay = (d: number) =>
    onChange({ ...shift, workingDays: shift.workingDays.includes(d) ? shift.workingDays.filter((x) => x !== d) : [...shift.workingDays, d].sort((a, b) => a - b) });

  return (
    <Section id="shift" title="Shift and working time">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div>
          <h3 className="text-sm font-bold text-slate-800">Shift</h3>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-700">
            <label className="inline-flex items-center gap-2">
              Starts
              <input
                type="time"
                aria-label="Shift start"
                value={shift.start}
                onChange={(e) => onChange({ ...shift, start: e.target.value })}
                className="rounded-md border border-slate-300 px-2 py-1 text-sm tabular-nums focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </label>
            <label className="inline-flex items-center gap-2">
              Ends
              <input
                type="time"
                aria-label="Shift end"
                value={shift.end}
                onChange={(e) => onChange({ ...shift, end: e.target.value })}
                className="rounded-md border border-slate-300 px-2 py-1 text-sm tabular-nums focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </label>
            <span className="rounded-md bg-slate-100 px-2 py-1 font-semibold text-slate-800" aria-label="Shift length">
              {length == null ? '—' : fmtDuration(length)}
              {overnight && <span className="font-normal text-slate-500"> · ends the next day</span>}
            </span>
          </div>

          <h3 className="mt-5 text-sm font-bold text-slate-800">Working days</h3>
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Working days">
            {DAY_NAMES.map((name, d) => {
              const on = shift.workingDays.includes(d);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(d)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${
                    on ? 'border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {name.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-bold text-slate-800">Breaks taken off the shift</h3>
          <ul className="mt-2 space-y-2">
            {shift.breaks.map((b, i) => (
              <li key={i} className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label={`Break ${i + 1} name`}
                  value={b.label}
                  onChange={(e) => setBreak(i, { label: e.target.value })}
                  placeholder="e.g. Lunch"
                  className={`min-w-0 flex-1 rounded-md border px-2 py-1 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200 ${b.label.trim() ? 'border-slate-300 text-slate-900' : 'border-red-400 bg-red-50 text-red-900'}`}
                />
                <NumberInput label={`Break ${i + 1} minutes`} value={b.minutes} onChange={(minutes) => setBreak(i, { minutes })} max={1440} suffix="min" />
                <button
                  type="button"
                  onClick={() => onChange({ ...shift, breaks: shift.breaks.filter((_, j) => j !== i) })}
                  aria-label={`Remove break ${b.label || i + 1}`}
                  className="rounded-md px-2 py-1 text-sm text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => onChange({ ...shift, breaks: [...shift.breaks, { label: '', minutes: 15 }] })}
            className="mt-2 rounded-md border border-dashed border-slate-300 px-3 py-1.5 text-sm font-semibold text-indigo-600 hover:bg-indigo-50"
          >
            + Add break
          </button>

          <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center" aria-label="Time per working day">
            <div>
              <dt className="text-xs font-semibold text-slate-500">Shift</dt>
              <dd className="text-base font-bold tabular-nums text-slate-900">{length == null ? '—' : fmtDuration(length)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">− Breaks</dt>
              <dd className="text-base font-bold tabular-nums text-slate-900">{fmtDuration(breaks)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">= Productive</dt>
              <dd className="text-base font-bold tabular-nums text-indigo-700" aria-label="Productive time per day">
                {productive} min · {fmtDuration(productive)}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </Section>
  );
}
