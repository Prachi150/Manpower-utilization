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
  /** Standard manpower minutes from the Time Calculation sheet and the sample quantity; set on the cards' tests. */
  standard?: import('@/lib/utilization').TestStandard;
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

/** Work outside the assigned tests, logged in LG's manpower form (IOsense table Manpower_workload; iosense.md §2.6). */
export interface OtherTask {
  /** Unique: `<row id>:<index in the row>`. */
  id: string;
  /** The form row it came from. */
  rowId: string;
  /** When the work was done (the form's date and time, D0; epoch ms). */
  at: number;
  /** The person as the form's dropdown stores them, e.g. "yadwinderSingh". */
  who: string;
  /** What was done (D2). */
  title: string;
  /** Time spent, in hours (D3; decimals allowed). */
  hours: number;
  /** The row's overall remark (D4), shared by every entry of the row. */
  remark?: string;
}

export interface PersonSummary {
  person: Person;
  /** Tests overlapping the range, newest first. */
  tests: Test[];
  /** Other tasks logged in the manpower form in the range, newest first. */
  otherTasks: OtherTask[];
  counts: Partial<Record<StatusKey, number>>;
  /** Tests in progress now. */
  activeTests: number;
  /** Tests that started in the range (each counted once, where it starts). */
  testsCounted: number;
  /** How many of those matched a Time Calculation sheet row by name (the rest took the default row, Zero Hour Test). */
  testsMatched: number;
  /** Work time in the range, in hours: standard test time + other tasks' hours. */
  assignedHours: number;
  /** Standard test time: the standard minutes of each counted test, summed, in hours. */
  testHours: number;
  /** Hours logged in the manpower form in the range. */
  otherHours: number;
  /** Productive hours in the range: working days × (shift − breaks). */
  totalHours: number;
  /** Working days in the range (at least 1): shift hours and lunch/tea/meeting hours are this × the rule's minutes. */
  workingDays: number;
  /** assignedHours ÷ totalHours × 100; can exceed 100 when work exceeds productive time. */
  utilization: number;
  /** RTMS work in the range, newest first. */
  activities: Activity[];
  activityCounts: Partial<Record<ActivityKind, number>>;
  /** Approvals waiting on this person now (not limited to the range), oldest first. */
  waiting: PendingApproval[];
  /** Utilization on each of the last 7 working days up to the range's end (oldest first). */
  trend: { day: number; percent: number }[];
}

export type UnmatchedReason = 'no match' | 'ambiguous' | 'blank' | 'alias target unknown';

/** A person value (test-log inspector, or an RTMS email) that could not be tied to exactly one person. */
export interface UnmatchedName {
  raw: string;
  /** Items carrying this value: tests, RTMS rows, or form entries. */
  tests: number;
  reason: UnmatchedReason;
  source: 'test logs' | 'RTMS' | 'work form';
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
  /** The utilization rule the figures use (Time Calculation rows, samples, shift, breaks, working days). */
  utilizationRule: import('@/lib/utilization').UtilizationRule;
  /** Colour limits (UserConfig settings, else 80 / 60). */
  bands: import('@/lib/utilization').BandLimits;
  /** Whether the dashboard reached its settings in IOsense UserConfig (the header's dot). */
  userConfig: UserConfigStatus;
  /** How the IOsense contact list became the people shown. */
  contactStats?: import('@/lib/people').ContactStats;
  /** With "only the people I pick" in Settings: how many of the lab list are picked. Undefined when everyone is shown. */
  pickedPeople?: number;
}

/** The dashboard's read of its settings from IOsense UserConfig. */
export interface UserConfigStatus {
  /** loaded: saved settings applied; none: reached, nothing saved (dashboard-config.json applies); failed: not reached. */
  state: 'loaded' | 'none' | 'failed';
  /** For the dot's tooltip. */
  message: string;
  updatedAt?: string | null;
}
