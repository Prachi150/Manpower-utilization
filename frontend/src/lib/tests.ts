import type { Device, Test } from '@/types/workforce';
import { classifyTest } from './status';
import { clean, epoch, num } from './text';

const HOUR = 3_600_000;

/** A row of PUT /api/account/LGEC/testLogs/{page}/{limit}, as IOsense returns it (fields used here). */
export interface RawTestLog {
  _id: string;
  devID: string;
  planId?: string | null;
  testType?: string | null;
  productCategory?: string | null;
  partName?: string | null;
  partNumber?: string | null;
  supplierName?: string | null;
  testName?: string | null;
  inspector?: string | null;
  sampleQuantityTested?: number | string | null;
  /** ISO timestamps (UTC). */
  startDateTime?: string | null;
  endDateTime?: string | null;
  /** Hours; mostly null. */
  plannedDuration?: number | string | null;
  /** "Not Started" | "In Progress" | "Completed"; lags reality. */
  status?: string | null;
}

/** A test log → Test, or null when it has no usable start date. */
export function toTest(raw: RawTestLog, device: Device, now: number): Test | null {
  const start = epoch(raw.startDateTime);
  if (start == null) return null;
  const plannedHours = num(raw.plannedDuration);
  let end = epoch(raw.endDateTime);
  if (end == null || end < start) end = plannedHours != null && plannedHours > 0 ? start + plannedHours * HOUR : start;
  return {
    id: raw._id,
    devID: raw.devID,
    deviceName: device.name,
    testName: clean(raw.testName) || 'Untitled test',
    testType: clean(raw.testType) || 'Unspecified',
    productCategory: clean(raw.productCategory),
    partName: clean(raw.partName),
    partNumber: clean(raw.partNumber),
    supplier: clean(raw.supplierName),
    planId: clean(raw.planId) || undefined,
    sampleQuantity: num(raw.sampleQuantityTested),
    start,
    end,
    status: classifyTest(clean(raw.status), start, end, now),
    inspector: clean(raw.inspector),
  };
}

/** Converts rows, counting those that can't be shown. */
export function toTests(rows: readonly RawTestLog[], device: Device, now: number) {
  const tests: Test[] = [];
  let skipped = 0;
  for (const row of rows) {
    const t = toTest(row, device, now);
    if (t) tests.push(t);
    else skipped++;
  }
  return { tests, skipped };
}
