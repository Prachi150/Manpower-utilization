import type { ContactRecord } from '@/lib/people';
import { clean, epoch, norm } from '@/lib/text';
import { ENDPOINTS, iosense } from './client';

/** A contact as IOsense returns it. Only the fields below are read; mobiles, notes etc. are never kept. */
interface RawContact {
  _id?: unknown;
  name?: { first?: unknown; last?: unknown } | null;
  emails?: unknown;
  customColumnValues?: Record<string, unknown> | null;
  jobTitle?: unknown;
  timeCreated?: unknown;
}

interface RawColumn {
  columnName?: unknown;
  columnKey?: unknown;
}

/** The Department column's key (custom_department_<uuid>), looked up by name, never hard-coded. */
export function departmentKey(columns: readonly RawColumn[]): string | null {
  const col = columns.find((c) => norm(c.columnName) === 'department');
  return typeof col?.columnKey === 'string' ? col.columnKey : null;
}

/** Raw contacts → the fields this dashboard keeps. Phone numbers and other fields are dropped here. */
export function toContactRecords(raw: readonly RawContact[], deptKey: string | null): ContactRecord[] {
  return raw
    .filter((c) => typeof c?._id === 'string')
    .map((c) => ({
      id: c._id as string,
      name: clean(`${clean(c.name?.first)} ${clean(c.name?.last)}`),
      emails: (Array.isArray(c.emails) ? c.emails : []).map((e) => norm(typeof e === 'string' ? e : (e as { email?: unknown })?.email)).filter(Boolean),
      department: deptKey ? clean(c.customColumnValues?.[deptKey]) : '',
      jobTitle: clean(c.jobTitle),
      created: epoch(c.timeCreated) ?? Number.MAX_SAFE_INTEGER,
    }));
}

/** The contact list with each contact's Department. Both calls are GETs returning {success, data: []}. */
export async function fetchContacts(signal?: AbortSignal): Promise<ContactRecord[]> {
  const [columns, contacts] = await Promise.all([
    iosense<RawColumn[]>('GET', ENDPOINTS.contactColumns, undefined, signal),
    iosense<RawContact[]>('GET', ENDPOINTS.contacts, undefined, signal),
  ]);
  return toContactRecords(Array.isArray(contacts) ? contacts : [], departmentKey(Array.isArray(columns) ? columns : []));
}
