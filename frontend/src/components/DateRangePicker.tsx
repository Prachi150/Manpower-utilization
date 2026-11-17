'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type Periodicity = 'Hourly' | 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly';

const PERIODICITY_BY_PRESET: Record<string, Periodicity[]> = {
  'Custom': ['Hourly', 'Daily', 'Weekly', 'Monthly', 'Quarterly'],
  'Today': ['Hourly'],
  'Yesterday': ['Hourly'],
  'Current Week': ['Daily', 'Hourly'],
  'Previous Week': ['Daily', 'Hourly'],
  'Previous 7 Days': ['Daily', 'Hourly'],
  'Current Month': ['Weekly', 'Daily'],
  'Previous Month': ['Weekly', 'Daily'],
  'Previous 3 Months': ['Monthly', 'Weekly', 'Daily'],
  'Previous 12 Months': ['Monthly', 'Weekly', 'Daily'],
  'Current Year': ['Quarterly', 'Monthly', 'Weekly'],
  'Previous Year': ['Quarterly', 'Monthly', 'Weekly'],
};

export const getPeriodicityOptions = (preset: string): Periodicity[] =>
  PERIODICITY_BY_PRESET[preset] || ['Hourly'];

export interface DateRange {
  start: Date;
  end: Date;
  presetLabel: string;
  periodicity: Periodicity;
}

interface Props {
  value: DateRange;
  onChange: (r: DateRange) => void;
}

const PRESETS = [
  'Custom', 'Today', 'Yesterday', 'Current Week', 'Previous Week',
  'Previous 7 Days', 'Current Month', 'Previous Month',
  'Previous 3 Months', 'Previous 12 Months', 'Current Year', 'Previous Year',
] as const;

const MONTH_NAMES = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const MONTH_DISPLAY = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['S','M','T','W','T','F','S'];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const computePreset = (preset: string): { start: Date; end: Date } => {
  const now = new Date();
  switch (preset) {
    case 'Today': return { start: startOfDay(now), end: endOfDay(now) };
    case 'Yesterday': { const y = addDays(now, -1); return { start: startOfDay(y), end: endOfDay(y) }; }
    case 'Current Week': {
      const day = now.getDay(); const monday = addDays(now, -((day + 6) % 7));
      return { start: startOfDay(monday), end: endOfDay(now) };
    }
    case 'Previous Week': {
      const day = now.getDay(); const thisMon = addDays(now, -((day + 6) % 7));
      return { start: startOfDay(addDays(thisMon, -7)), end: endOfDay(addDays(thisMon, -1)) };
    }
    case 'Previous 7 Days': return { start: startOfDay(addDays(now, -6)), end: endOfDay(now) };
    case 'Current Month': return { start: startOfDay(new Date(now.getFullYear(), now.getMonth(), 1)), end: endOfDay(now) };
    case 'Previous Month': {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: startOfDay(first), end: endOfDay(last) };
    }
    case 'Previous 3 Months': return { start: startOfDay(addMonths(now, -3)), end: endOfDay(now) };
    case 'Previous 12 Months': return { start: startOfDay(addMonths(now, -12)), end: endOfDay(now) };
    case 'Current Year': return { start: startOfDay(new Date(now.getFullYear(), 0, 1)), end: endOfDay(now) };
    case 'Previous Year': return { start: startOfDay(new Date(now.getFullYear()-1, 0, 1)), end: endOfDay(new Date(now.getFullYear()-1, 11, 31)) };
    default: return { start: startOfDay(now), end: endOfDay(now) };
  }
};

const fmtTriggerDate = (d: Date) =>
  `${String(d.getDate()).padStart(2,'0')} ${MONTH_DISPLAY[d.getMonth()]} ${d.getFullYear()}`;
const fmtInputDate = (d: Date) =>
  `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
const fmtInputTime = (d: Date) =>
  `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
/** "dd/mm/yyyy" → that day at midnight, or null for anything else (incl. 31/02/2026). */
const parseDate = (s: string) => {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [dd, mm, yy] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(yy, mm - 1, dd);
  return d.getFullYear() === yy && d.getMonth() === mm - 1 && d.getDate() === dd ? d : null;
};
/** "hh:mm" on the base's day, or null. An end time covers its whole minute. */
const parseTime = (s: string, base: Date, isEnd: boolean) => {
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const x = new Date(base);
  x.setHours(Number(m[1]), Number(m[2]), isEnd ? 59 : 0, isEnd ? 999 : 0);
  return x;
};
/** A new day, keeping the time of day of `time`. */
const withTime = (day: Date, time: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds());

const POP_W = 580;
const POP_H = 540;
const PAD = 16;
/** Where the popover goes, from the trigger button's place on screen: right-aligned to it when there is room on the left, below it unless only above fits. */
function placePopover(t: DOMRect): React.CSSProperties {
  const horizontal = t.right - POP_W >= PAD ? { right: 0 } : { left: 0 };
  const above = t.bottom + POP_H + PAD > window.innerHeight && t.top - POP_H - PAD >= 0;
  return { ...horizontal, ...(above ? { bottom: t.height + 8 } : { top: t.height + 8 }) };
}

const INPUT = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15';

/**
 * A date or time box that keeps what is typed and applies it on leaving the box or pressing Enter.
 * Text that can't be applied goes back to the current value. Follows outside changes (presets, calendar).
 */
function FieldInput({ label, value, placeholder, onCommit }: { label: string; value: string; placeholder: string; onCommit: (text: string) => boolean }) {
  const id = useId();
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const commit = () => {
    if (text.trim() !== value && !onCommit(text.trim())) setText(value);
  };
  return (
    <div className="group">
      <label htmlFor={id} className="block text-[11px] font-semibold text-slate-500 group-focus-within:text-blue-700 mb-1">
        {label} *
      </label>
      <input
        id={id}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        className={INPUT}
      />
    </div>
  );
}

export default function DateRangePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>(value);
  const [viewMonth, setViewMonth] = useState(new Date(value.start.getFullYear(), value.start.getMonth(), 1));
  const [pickingStart, setPickingStart] = useState(true);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Opening starts from the applied range, and places the popover from the trigger button alone (measuring the
  // wrapper, which briefly contained the popover, used to push it off screen).
  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setDraft(value);
    setViewMonth(new Date(value.start.getFullYear(), value.start.getMonth(), 1));
    setPickingStart(true);
    if (triggerRef.current) setPopoverStyle(placePopover(triggerRef.current.getBoundingClientRect()));
    setOpen(true);
  };

  // Typed dates and times: keep the other end's time; an end before the start moves the other end.
  const setStart = (start: Date) => setDraft({ ...draft, start, end: draft.end < start ? endOfDay(start) : draft.end, presetLabel: 'Custom' });
  const setEnd = (end: Date) => setDraft({ ...draft, end, start: end < draft.start ? startOfDay(end) : draft.start, presetLabel: 'Custom' });
  const commitDate = (which: 'start' | 'end') => (text: string) => {
    const day = parseDate(text);
    if (!day) return false;
    if (which === 'start') setStart(withTime(day, draft.start));
    else setEnd(withTime(day, draft.end));
    setViewMonth(new Date(day.getFullYear(), day.getMonth(), 1));
    return true;
  };
  const commitTime = (which: 'start' | 'end') => (text: string) => {
    const t = parseTime(text, which === 'start' ? draft.start : draft.end, which === 'end');
    if (!t) return false;
    if (which === 'start') setStart(t);
    else if (t >= draft.start) setEnd(t);
    else return false;
    return true;
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const calendarCells = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const offset = first.getDay();
    const daysInMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate();
    const cells: (number | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewMonth]);

  const selectPreset = (p: string) => {
    const opts = getPeriodicityOptions(p);
    const periodicity = opts.includes(draft.periodicity) ? draft.periodicity : opts[0];
    if (p === 'Custom') { setDraft({ ...draft, presetLabel: 'Custom', periodicity }); return; }
    const { start, end } = computePreset(p);
    setDraft({ ...draft, start, end, presetLabel: p, periodicity });
    setViewMonth(new Date(start.getFullYear(), start.getMonth(), 1));
  };

  const pickDay = (day: number) => {
    const picked = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day, 0, 0, 0, 0);
    if (pickingStart) {
      setDraft({ ...draft, start: picked, end: endOfDay(picked), presetLabel: 'Custom' });
      setPickingStart(false);
    } else {
      if (picked < draft.start) {
        setDraft({ ...draft, start: picked, presetLabel: 'Custom' });
      } else {
        setDraft({ ...draft, end: endOfDay(picked), presetLabel: 'Custom' });
      }
      setPickingStart(true);
    }
  };

  const dateForDay = (day: number) =>
    new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day);

  const isStart = (day: number) => sameDay(dateForDay(day), draft.start);
  const isEnd = (day: number) => sameDay(dateForDay(day), startOfDay(draft.end));
  const inRange = (day: number) => {
    const d = dateForDay(day);
    return d > startOfDay(draft.start) && d < startOfDay(draft.end);
  };

  const apply = () => { onChange(draft); setOpen(false); };

  return (
    <div className="relative" ref={ref}>
      {/* Trigger bar */}
      <div className="flex items-center gap-3">
        {/* Duration pill */}
        <button
          ref={triggerRef}
          onClick={toggle}
          aria-expanded={open}
          className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-full px-4 py-2 text-sm shadow-card hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
        >
          <span className="bg-slate-900 text-white text-xs font-semibold px-2.5 py-0.5 rounded-full">
            {value.presetLabel}
          </span>
          <span className="text-slate-700 font-medium">
            {fmtTriggerDate(value.start)} - {fmtTriggerDate(value.end)}
          </span>
          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </button>

      </div>

      {/* Popover */}
      {open && (
        <div
          style={popoverStyle}
          className="absolute z-50 bg-white rounded-2xl shadow-popover border border-slate-200 flex w-[580px] max-w-[calc(100vw-2rem)] overflow-hidden"
        >
          {/* Preset sidebar */}
          <div className="w-[170px] border-r border-slate-100 py-3 flex-shrink-0">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => selectPreset(p)}
                className={`w-full text-left px-5 py-2 text-[13px] transition-colors ${
                  draft.presetLabel === p
                    ? 'bg-slate-100 text-slate-900 font-semibold border-r-2 border-slate-900'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {/* Right content */}
          <div className="flex-1 p-5">
            {/* Date/Time inputs */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              <FieldInput label="Start Date" placeholder="dd/mm/yyyy" value={fmtInputDate(draft.start)} onCommit={commitDate('start')} />
              <FieldInput label="Start Time" placeholder="hh:mm" value={fmtInputTime(draft.start)} onCommit={commitTime('start')} />
              <FieldInput label="End Date" placeholder="dd/mm/yyyy" value={fmtInputDate(draft.end)} onCommit={commitDate('end')} />
              <FieldInput label="End Time" placeholder="hh:mm" value={fmtInputTime(draft.end)} onCommit={commitTime('end')} />
            </div>

            {/* Calendar */}
            <div className="mt-5">
              {/* Month header */}
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-semibold text-slate-800">
                  {MONTH_NAMES[viewMonth.getMonth()]} {viewMonth.getFullYear()} ▾
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setViewMonth(addMonths(viewMonth, -1))}
                    className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                  >
                    ‹
                  </button>
                  <button
                    onClick={() => setViewMonth(addMonths(viewMonth, 1))}
                    className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                  >
                    ›
                  </button>
                </div>
              </div>

              {/* Weekday headers */}
              <div className="grid grid-cols-7 mb-1">
                {DAYS.map((d, i) => (
                  <div key={i} className="text-center text-[11px] font-medium text-slate-400 py-1">{d}</div>
                ))}
              </div>

              {/* Month label row */}
              <div className="text-[10px] text-slate-400 font-medium mb-1 pl-1">
                {MONTH_NAMES[viewMonth.getMonth()]}
              </div>

              {/* Day cells */}
              <div className="grid grid-cols-7 text-sm">
                {calendarCells.map((c, i) => {
                  if (c === null) return <div key={i} className="h-9" />;

                  const today = new Date();
                  const isToday = c === today.getDate() && viewMonth.getMonth() === today.getMonth() && viewMonth.getFullYear() === today.getFullYear();
                  const isS = isStart(c);
                  const isE = isEnd(c);
                  const isMid = inRange(c);

                  // Background band for range
                  let bgClass = '';
                  if (isS && isE) bgClass = '';
                  else if (isS) bgClass = 'bg-gradient-to-r from-transparent to-blue-50 rounded-l-full';
                  else if (isE) bgClass = 'bg-gradient-to-l from-transparent to-blue-50 rounded-r-full';
                  else if (isMid) bgClass = 'bg-blue-50';

                  return (
                    <div key={i} className={`relative h-9 flex items-center justify-center ${bgClass}`}>
                      <button
                        onClick={() => pickDay(c)}
                        className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                          isS || isE
                            ? 'bg-slate-900 text-white font-semibold'
                            : isToday
                            ? 'border-2 border-slate-400 text-slate-800 font-medium'
                            : isMid
                            ? 'text-blue-700 font-medium hover:bg-blue-100'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {c}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-3 mt-5 pt-4 border-t border-slate-100">
              <button
                onClick={() => setOpen(false)}
                className="px-5 py-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={apply}
                className="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
