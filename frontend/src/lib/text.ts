/* Tolerant readers: IOsense fields can be null, "", "N/A", padded, or carry invisible characters. */

const ZERO_WIDTH = /[​-‏⁠﻿]/g;

/** Display text: zero-width characters removed, whitespace collapsed, placeholders treated as empty. */
export function clean(v: unknown): string {
  const s = typeof v === 'string' ? v : v == null ? '' : String(v);
  const t = s.replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
  return t === 'N/A' || t === 'None' || t === ':' || t === '------' ? '' : t;
}

/** Comparison key: clean() and lower-cased. */
export const norm = (v: unknown) => clean(v).toLowerCase();

export function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** ISO timestamp → epoch ms, or null. */
export function epoch(v: unknown): number | null {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) && t > 1e11 ? t : null;
}
