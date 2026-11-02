import type { RawTableRow } from '@/lib/rtms';
import { ENDPOINTS, iosense } from './client';

/** Rows per getRows3 page, as LG's RTMS app reads its tables. */
export const TABLE_PAGE_SIZE = 200;
/** A safety stop: 100 pages is 20,000 rows, far above any table recorded (largest: 4,432). */
const MAX_PAGES = 100;

/** Every row of one RTMS table. The call has no date filter, so the whole table is read. Page 1 gives the total; the rest follow 4 at a time. */
export async function fetchTableRows(devID: string, signal?: AbortSignal): Promise<RawTableRow[]> {
  const page = (n: number) =>
    iosense<{ totalCount?: number; rows?: RawTableRow[] }>('PUT', ENDPOINTS.tableRows, { devID, limit: TABLE_PAGE_SIZE, page: n, rawData: true, exactMatch: false }, signal);
  const first = await page(1);
  const pages = Math.min(MAX_PAGES, Math.ceil((first.totalCount ?? 0) / TABLE_PAGE_SIZE));
  const rows = [...(first.rows ?? [])];
  for (let p = 2; p <= pages; p += 4) {
    const batch = await Promise.all(Array.from({ length: Math.min(4, pages - p + 1) }, (_, i) => page(p + i)));
    for (const b of batch) rows.push(...(b.rows ?? []));
  }
  return rows;
}
