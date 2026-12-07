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
  /** Completed tests: the plan's latest result report (Result_Plan D2), when one exists. */
  reportUrl?: string;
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

/** Work recorded in LG's RTMS tables (iosense.md §2.3), credited to the person by email. */
export type ActivityKind = 'planApproval' | 'resultApproval' | 'resultUpload' | 'planRequested' | 'planOperator' | 'resultRequested';

/** One piece of RTMS work at a point in time: an approval given, results submitted, a plan raised… */
export interface Activity {
  /** Unique per person: `<kind>:<row id>`. */
  id: string;
  kind: ActivityKind;
  /** When it happened (epoch ms). */
  at: number;
  /** Test plan or test item name, or the plan ID when the name is unknown. */
  title: string;
  planId?: string;
  /** Approval stage, e.g. "R&D TL". */
  stage?: string;
  /** Approval status when it is not APPROVED, or a part name. */
  detail?: string;
  /** The person value exactly as stored (an email). */
  who: string;
  /** Approvals given: the result report approved (PDF), or the plan's file, when known. */
  link?: string;
}

/** A test plan or result report waiting now at a stage where this person is an approver. */
export interface PendingApproval {
  /** Unique per approver: `<item>:<email>`. */
  id: string;
  /** The plan or report row (`plan:<row id>`), the same for every approver of its stage. */
  item: string;
  kind: 'plan' | 'result';
  title: string;
  planId?: string;
  stage: string;
  /** When it reached this stage, as far as the data shows (epoch ms). */
  since: number | null;
  who: string;
  /** The plan's file or the result report (PDF), when the row links one. */
  link?: string;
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
  /** RTMS work in the range, newest first. */
  activities: Activity[];
  activityCounts: Partial<Record<ActivityKind, number>>;
  /** Approvals waiting on this person now (not limited to the range), oldest first. */
  waiting: PendingApproval[];
}

export type UnmatchedReason = 'no match' | 'ambiguous' | 'blank' | 'alias target unknown';

/** A person value (test-log inspector, or an RTMS email) that could not be tied to exactly one person. */
export interface UnmatchedName {
  raw: string;
  /** Items carrying this value: tests, or RTMS rows. */
  tests: number;
  reason: UnmatchedReason;
  source: 'test logs' | 'RTMS';
}

export interface WorkforceView {
  range: Range;
  asOf: number;
  /** Grouped by department; within a department, people with work first. */
  people: PersonSummary[];
  unmatched: UnmatchedName[];
  notices: string[];
  /** Departments of the people listed, for the filter. */
  departments: string[];
  /** Statuses shown on cards and the board, in lifecycle order. */
  statuses: StatusDef[];
  /** How the IOsense contact list became the people shown. */
  contactStats?: import('@/lib/people').ContactStats;
}
