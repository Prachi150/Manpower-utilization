import { AuthRequiredError } from '@/auth/session';
import { buildPeople } from '@/lib/people';
import { runtimeConfig } from '@/lib/runtimeConfig';
import { shownStatuses } from '@/lib/status';
import { toTests } from '@/lib/tests';
import { buildWorkforce } from '@/lib/workforce';
import type { Range, Test, WorkforceView } from '@/types/workforce';
import { fetchContacts } from './iosense/contacts';
import { fetchTestLogs } from './iosense/testLogs';

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Loads one range from IOsense: the contact list plus every device's test logs, in parallel.
 * A device that fails becomes a notice and the rest still show; a rejected session asks for
 * sign-in; the contact list is required (without it no test can be tied to a person).
 */
export async function loadWorkforce(range: Range, opts: { asOf: number; signal?: AbortSignal }): Promise<WorkforceView> {
  const cfg = runtimeConfig();
  const [contactsResult, ...deviceResults] = await Promise.allSettled([
    fetchContacts(opts.signal),
    ...cfg.devices.map((d) => fetchTestLogs(d.devID, range.start, range.end, opts.signal)),
  ]);

  const failures = [contactsResult, ...deviceResults].filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason);
  const stop = failures.find((e) => e instanceof AuthRequiredError) ?? failures.find(isAbort);
  if (stop) throw stop;
  if (contactsResult.status === 'rejected') throw new Error(`The IOsense contact list could not be loaded: ${message(contactsResult.reason)}`);
  if (deviceResults.length && deviceResults.every((r) => r.status === 'rejected')) {
    throw new Error(`No test logs could be loaded: ${message((deviceResults[0] as PromiseRejectedResult).reason)}`);
  }

  const notices: string[] = [];
  const tests: Test[] = [];
  let skipped = 0;
  deviceResults.forEach((r, i) => {
    const device = cfg.devices[i];
    if (r.status === 'rejected') {
      notices.push(`${device.name} could not be loaded, so its tests are missing: ${message(r.reason)}`);
      return;
    }
    const converted = toTests(r.value, device, opts.asOf);
    tests.push(...converted.tests);
    skipped += converted.skipped;
  });
  if (skipped) notices.push(`${skipped} test log${skipped === 1 ? ' has' : 's have'} no start date and ${skipped === 1 ? 'is' : 'are'} not shown.`);

  return buildWorkforce({
    tests,
    people: buildPeople(contactsResult.value, cfg.people),
    range,
    asOf: opts.asOf,
    aliases: cfg.people.aliases,
    inspectorDepartments: cfg.people.inspectorDepartments,
    statuses: shownStatuses(cfg.statuses),
    notices,
  });
}
