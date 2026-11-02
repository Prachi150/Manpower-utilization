import type { Range } from '@/types/workforce';

export const HOUR_MS = 3_600_000;

/** Milliseconds covered by the union of spans clipped to the range; overlapping spans count once. */
export function coveredMs(spans: readonly { start: number; end: number }[], range: Range): number {
  const clipped = spans
    .map((s) => ({ start: Math.max(s.start, range.start), end: Math.min(s.end, range.end) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  let total = 0;
  let cur: { start: number; end: number } | null = null;
  for (const s of clipped) {
    if (cur && s.start <= cur.end) cur.end = Math.max(cur.end, s.end);
    else {
      if (cur) total += cur.end - cur.start;
      cur = { ...s };
    }
  }
  return cur ? total + cur.end - cur.start : 0;
}

export interface Utilization {
  assignedHours: number;
  totalHours: number;
  /** 0–100. */
  percent: number;
}

/**
 * The one place utilization is defined. Coverage: hours in the range during which the person has
 * at least one test running (planned time included), divided by the range's hours (24 per day).
 * A test's span is chamber time, not person time, so parallel tests are counted once and the
 * result never exceeds 100%. An "effort" mode would replace this function.
 */
export function utilization(spans: readonly { start: number; end: number }[], range: Range): Utilization {
  const rangeMs = Math.max(0, range.end - range.start);
  const covered = coveredMs(spans, range);
  return {
    assignedHours: covered / HOUR_MS,
    totalHours: rangeMs / HOUR_MS,
    percent: rangeMs ? Math.min(100, (covered / rangeMs) * 100) : 0,
  };
}
