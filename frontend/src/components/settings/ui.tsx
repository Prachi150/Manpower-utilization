'use client';

/* Building blocks shared by the Settings page sections. */

export function Section({ id, title, description, children, aside }: { id: string; title: string; description?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="rounded-2xl border border-slate-200 bg-white shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-bold text-slate-900">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
        {aside}
      </header>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

/** A whole-number input that keeps what is typed and reports NaN for an empty or invalid value. */
export function NumberInput({
  value,
  onChange,
  label,
  min = 0,
  max,
  step = 1,
  className = 'w-20',
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  suffix?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        className={`${className} rounded-md border px-2 py-1 text-sm tabular-nums focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200 ${
          Number.isFinite(value) && value >= min && (max == null || value <= max) ? 'border-slate-300 bg-white text-slate-900' : 'border-red-400 bg-red-50 text-red-900'
        }`}
      />
      {suffix && <span className="text-sm text-slate-500">{suffix}</span>}
    </span>
  );
}

/** "6 h 45 min", "8 h", "45 min". */
export function fmtDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
