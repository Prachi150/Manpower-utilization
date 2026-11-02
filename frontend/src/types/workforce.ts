/** Test statuses the dashboard knows about. Which ones are shown is set in dashboard-config.json. */
export type StatusKey = 'scheduled' | 'notStarted' | 'inProgress' | 'downtime' | 'completed' | 'cancelled';

export interface StatusDef {
  key: StatusKey;
  label: string;
  color: string; // tailwind bg class
}

/** A device whose test logs are read (a chamber, or the bench-test device). */
export interface Device {
  devID: string;
  name: string;
}

export interface Range {
  start: number; // epoch ms
  end: number; // epoch ms
}

/** One test from LGEC/testLogs, cleaned up, with its status as of "now". */
export interface Test {
  id: string;
  devID: string;
  deviceName: string;
  testName: string;
  testType: string;
  productCategory: string;
  partName: string;
  partNumber: string;
  supplier: string;
  planId?: string;
  sampleQuantity: number | null;
  start: number;
  end: number;
  status: StatusKey;
  /** The inspector value exactly as typed in LG's form (trimmed). */
  inspector: string;
}

/** One lab member, built from one or more IOsense contacts that share an email. */
export interface Person {
  /** The primary contact's ID. */
  id: string;
  contactIds: string[];
  name: string;
  initials: string;
  emails: string[]; // lower-cased
  department: string;
}

export interface PersonSummary {
  person: Person;
  /** Tests overlapping the range, newest first. */
  tests: Test[];
  counts: Partial<Record<StatusKey, number>>;
  /** Tests in progress now. */
  activeTests: number;
  /** Hours in the range with at least one of the person's tests running. */
  assignedHours: number;
  totalHours: number;
  /** 0–100. */
  utilization: number;
}

export type UnmatchedReason = 'no match' | 'ambiguous' | 'blank' | 'alias target unknown';

/** An inspector value from the test logs that could not be tied to exactly one person. */
export interface UnmatchedName {
  raw: string;
  tests: number;
  reason: UnmatchedReason;
}

export interface WorkforceView {
  range: Range;
  asOf: number;
  /** Active people first, then idle members of the configured inspector departments. */
  people: PersonSummary[];
  unmatched: UnmatchedName[];
  notices: string[];
  /** Departments of the people listed, for the filter. */
  departments: string[];
  /** Statuses shown on cards and the board, in lifecycle order. */
  statuses: StatusDef[];
}
