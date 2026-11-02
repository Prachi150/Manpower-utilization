import type { RawTestLog } from '@/lib/tests';
import { ENDPOINTS, iosense } from './client';

/** Rows per testLogs page. LG's own app uses 50 and 100. */
export const PAGE_SIZE = 100;

/** Every test log of one device overlapping [from, to]. Page 1 gives the total; the rest follow 4 at a time. */
export async function fetchTestLogs(devID: string, from: number, to: number, signal?: AbortSignal): Promise<RawTestLog[]> {
  const body = { startTime: new Date(from).toISOString(), endTime: new Date(to).toISOString(), devID, search: {} };
  const page = (n: number) => iosense<{ totalCount?: number; data?: RawTestLog[] }>('PUT', ENDPOINTS.testLogs(n, PAGE_SIZE), body, signal);
  const first = await page(1);
  const pages = Math.ceil((first.totalCount ?? 0) / PAGE_SIZE);
  const rows = [...(first.data ?? [])];
  for (let p = 2; p <= pages; p += 4) {
    const batch = await Promise.all(Array.from({ length: Math.min(4, pages - p + 1) }, (_, i) => page(p + i)));
    for (const b of batch) rows.push(...(b.data ?? []));
  }
  return rows;
}
