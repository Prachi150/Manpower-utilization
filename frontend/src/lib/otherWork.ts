import type { OtherTask } from '@/types/workforce';
import type { RawTableRow } from './rtms';
import { clean, epoch, norm, num } from './text';

/**
 * LG's manpower form (IOsense I/O Forms "LG_Manpower") records work done outside the assigned
 * tests: meetings, calibration, audits… Each submission is one row of the IOsense table
 * `Manpower_workload`, read with getRows3 like the RTMS tables (iosense.md §2.6):
 *
 *   D0  date and time of the work (epoch ms)
 *   D1  JSON list of people, as the form's dropdown stores them ("yadwinderSingh")
 *   D2  JSON list of what each did
 *   D3  JSON list of hours each spent (decimals allowed)
 *   D4  one remark for the whole row
 *
 * D1, D2 and D3 line up by position: entry i is person i, task i, hours i. One person can appear
 * several times in a row, and a day can have several rows. Each entry becomes one OtherTask.
 */

export interface OtherWorkConfig {
  /** Read the form's table and credit its hours. */
  enabled: boolean;
  /** The IOsense table the form writes to. */
  devID: string;
  /** Form value → the label the form shows for it ("yadwinderSingh": "Yadwinder Singh"), used to find the contact. */
  labels: Record<string, string>;
  /** Form value → contact ID, when the label alone does not find the person (or finds two). */
  people: Record<string, string>;
  /** Row IDs (`_id`) to leave out, e.g. the test entry made when the form was built. */
  ignoreRowIds: string[];
}

export const DEFAULT_OTHER_WORK: OtherWorkConfig = {
  enabled: true,
  devID: 'Manpower_workload',
  // The form's dropdown on 17 Dec 2026.
  labels: {
    yadwinderSingh: 'Yadwinder Singh',
    neerajPathak: 'Neeraj Pathak',
    vijaySingh: 'Vijay Singh',
    jaspreetSingh: 'Jaspreet Singh',
    omPrakash: 'Om Prakash',
    gajender: 'Gajender',
    hemraj: 'Hemraj',
  },
  people: {},
  // The row entered to try the form out (17 Dec 2026, "THIS IS A TEST ENTRY").
  ignoreRowIds: ['6b239b404657c24198a9633c'],
};

/** Text that marks a trial submission, wherever it appears in the row (its remark or a task). */
const TEST_ENTRY = /\btest entry\b/i;

/** A cell that holds a JSON list (or already is one): `["a","b"]` → ['a', 'b']. Anything else is an empty list. */
function listCell(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (typeof v !== 'string' || !v.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(v);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** When the row's work was done: D0 as epoch ms (or a numeric string), else when the row was written. */
function rowTime(row: RawTableRow): number | null {
  const n = num(row.data?.D0);
  if (n != null && n > 1e11) return n;
  return epoch(row.data?.D0) ?? epoch(row.createdAt);
}

export interface OtherWorkRead {
  tasks: OtherTask[];
  /** Rows left out: the configured test rows and rows marked "test entry". */
  ignored: number;
  /** Rows with no usable date. */
  undated: number;
  /** Entries left out: a person with no task or hours beside it, or hours that are not a number above 0. */
  malformed: number;
}

/** The form's rows → one task per entry. Nothing is guessed: an entry that is incomplete is counted in `malformed` and left out. */
export function toOtherTasks(rows: readonly RawTableRow[], cfg: Pick<OtherWorkConfig, 'ignoreRowIds'>): OtherWorkRead {
  const ignore = new Set(cfg.ignoreRowIds.map(clean));
  const out: OtherWorkRead = { tasks: [], ignored: 0, undated: 0, malformed: 0 };
  for (const row of rows) {
    const people = listCell(row.data?.D1);
    const titles = listCell(row.data?.D2);
    const hours = listCell(row.data?.D3);
    const remark = clean(row.data?.D4);
    if (ignore.has(clean(row._id)) || TEST_ENTRY.test(remark) || titles.some((t) => TEST_ENTRY.test(clean(t)))) {
      out.ignored++;
      continue;
    }
    const at = rowTime(row);
    if (at == null) {
      out.undated++;
      continue;
    }
    people.forEach((p, i) => {
      const who = clean(p);
      const title = clean(titles[i]);
      const h = num(hours[i]);
      if (!who || !title || h == null || !(h > 0)) {
        out.malformed++;
        return;
      }
      out.tasks.push({ id: `${row._id}:${i}`, rowId: row._id, at, who, title, hours: h, remark: remark || undefined });
    });
  }
  return out;
}

/** "yadwinderSingh" → "Yadwinder Singh"; "omPrakash" → "Om Prakash"; "hemraj" → "Hemraj". A configured label wins. */
export function formLabel(who: string, labels: Record<string, string>): string {
  const configured = Object.entries(labels).find(([k]) => norm(k) === norm(who))?.[1];
  if (configured && clean(configured)) return clean(configured);
  return clean(who)
    .replace(/[_.-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

/** The form value with its label, for the Unmatched names notice: "rahulSharma (Rahul Sharma)". */
export const formValueShown = (who: string, labels: Record<string, string>) => {
  const label = formLabel(who, labels);
  return norm(label) === norm(who) ? who : `${who} (${label})`;
};

/** Hours of the tasks whose time falls in the range. */
export function otherHoursIn(tasks: readonly OtherTask[], range: { start: number; end: number }): number {
  return tasks.reduce((sum, t) => (t.at >= range.start && t.at <= range.end ? sum + t.hours : sum), 0);
}
