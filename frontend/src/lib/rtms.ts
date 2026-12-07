import type { Activity, ActivityKind, PendingApproval } from '@/types/workforce';
import { clean, epoch, norm, num } from './text';

/** A row of PUT /api/account/table/getRows3 with rawData: true (iosense.md §2.3). Columns are inside `data`. */
export interface RawTableRow {
  _id: string;
  devID?: string;
  /** When the row was written (ISO). */
  createdAt?: string | null;
  data?: Record<string, unknown> | null;
}

/** LG's RTMS tables (IOsense devices of type CUSTOM_TABLE03) that record who did what. */
export const RTMS_TABLES = {
  testPlan: 'Test_Plan',
  testPlanApproval: 'Test_Plan_Approval',
  resultPlan: 'Result_Plan',
  resultPlanApproval: 'Result_Plan_Approval',
  resultUpload: 'Result_Upload',
} as const;

export type RtmsTable = keyof typeof RTMS_TABLES;
export type RtmsRows = Partial<Record<RtmsTable, readonly RawTableRow[]>>;

/** Names on cards and task boards, in display order. */
export const ACTIVITY_KINDS: { key: ActivityKind; label: string; short: string }[] = [
  { key: 'planApproval', label: 'Test plans approved', short: 'Plan approval' },
  { key: 'resultApproval', label: 'Result reports approved', short: 'Result approval' },
  { key: 'resultUpload', label: 'Results uploaded', short: 'Result upload' },
  { key: 'planRequested', label: 'Test plans requested', short: 'Plan requested' },
  { key: 'planOperator', label: 'Test plans as operator', short: 'Plan operator' },
  { key: 'resultRequested', label: 'Result reports requested', short: 'Result requested' },
];

const col = (r: RawTableRow, c: string) => r.data?.[c];

/** A web link from a cell (Test_Plan D1 file link, Result_Plan D2 report link); anything else is ignored. */
const webLink = (v: unknown) => {
  const s = clean(v);
  return /^https?:\/\//i.test(s) ? s : undefined;
};

/** Epoch ms from a number, a numeric string (D7, D4 are epoch ms) or an ISO string. */
function time(v: unknown): number | null {
  const n = num(v);
  if (n != null && n > 1e11) return n;
  return epoch(v);
}

/** Email-like values in a cell (approver columns hold one; tolerate "a@x, b@y"). */
function emails(v: unknown): string[] {
  return clean(v)
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter((s) => s.includes('@'));
}

/** A stages / approvers cell: {"<stage label>": [{email, name}], …}, as an object or a JSON string. */
function stageMap(v: unknown): Map<string, string[]> {
  let obj: unknown = v;
  if (typeof v === 'string') {
    try {
      obj = JSON.parse(v);
    } catch {
      obj = null;
    }
  }
  const map = new Map<string, string[]>();
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return map;
  for (const [stage, people] of Object.entries(obj as Record<string, unknown>)) {
    const list = Array.isArray(people) ? people : [];
    const found = list.flatMap((p) => emails(p && typeof p === 'object' ? (p as { email?: unknown }).email : p));
    // Labels differ in case between rows ("Product Incharge" / "Product incharge").
    map.set(norm(stage), [...(map.get(norm(stage)) ?? []), ...found]);
  }
  return map;
}

/**
 * Each test plan's latest result report: Result_Plan rows whose D1 equals the plan ID exactly, newest
 * by D4 (requested time), else `createdAt`. Rows without a web link in D2 (some hold ".") are skipped,
 * so a plan whose newest request has no PDF yet keeps its previous report.
 */
export function latestReportLinks(rows: readonly RawTableRow[] | undefined): Map<string, string> {
  const latest = new Map<string, { at: number; link: string }>();
  for (const r of rows ?? []) {
    const planId = clean(col(r, 'D1'));
    const link = webLink(col(r, 'D2'));
    if (!planId || !link) continue;
    const at = time(col(r, 'D4')) ?? epoch(r.createdAt) ?? 0;
    const prev = latest.get(planId);
    if (!prev || at >= prev.at) latest.set(planId, { at, link });
  }
  return new Map([...latest].map(([planId, { link }]) => [planId, link]));
}

const APPROVED = 'approved';
/** A plan or result whose status says it is finished waits on no one. */
const CLOSED = /\b(approved|rejected|cancel+ed|closed|completed)\b/i;

/**
 * RTMS rows → work items and approvals waiting now. Each item keeps the raw person value (`who`);
 * buildWorkforce ties it to a person with the same rules as test-log inspectors.
 */
export function toRtmsWork(rows: RtmsRows): { activities: Activity[]; pending: PendingApproval[]; skipped: number } {
  const activities: Activity[] = [];
  const pending: PendingApproval[] = [];
  let skipped = 0;
  const add = (kind: ActivityKind, row: RawTableRow, at: number | null, who: unknown, item: Omit<Activity, 'id' | 'kind' | 'at' | 'who'>) => {
    const people = emails(who);
    if (!people.length) return;
    if (at == null) {
      skipped++;
      return;
    }
    for (const email of people) activities.push({ id: `${kind}:${row._id}:${norm(email)}`, kind, at, who: email, ...item });
  };

  const plans = new Map<string, { name: string; part: string; link?: string }>();
  for (const r of rows.testPlan ?? []) plans.set(clean(col(r, 'D0')), { name: clean(col(r, 'D2')), part: clean(col(r, 'D4')), link: webLink(col(r, 'D1')) });
  const results = new Map<string, { name: string; planId: string; link?: string }>();
  for (const r of rows.resultPlan ?? []) results.set(clean(col(r, 'D0')), { name: clean(col(r, 'D13')), planId: clean(col(r, 'D1')), link: webLink(col(r, 'D2')) });
  const reports = latestReportLinks(rows.resultPlan);

  // Approvals given; also which (id, stage) pairs are already approved, and when each id last moved on.
  const approvedStages = new Set<string>();
  const lastApproval = new Map<string, number>();
  const approvals = (kind: 'planApproval' | 'resultApproval', list: readonly RawTableRow[] | undefined) => {
    for (const r of list ?? []) {
      const id = clean(col(r, 'D0'));
      const stage = clean(col(r, 'D1'));
      const status = clean(col(r, 'D3'));
      const at = epoch(r.createdAt);
      const key = `${kind}|${id}`;
      if (norm(status) === APPROVED) {
        approvedStages.add(`${key}|${norm(stage)}`);
        if (at != null) lastApproval.set(key, Math.max(lastApproval.get(key) ?? 0, at));
      }
      const result = kind === 'resultApproval' ? results.get(id) : undefined;
      const title = (kind === 'planApproval' ? plans.get(id)?.name : result?.name) || id || 'Unnamed';
      const planId = (kind === 'planApproval' ? id : result?.planId) || undefined;
      add(kind, r, at, col(r, 'D4'), {
        title,
        planId,
        stage: stage || undefined,
        detail: status && norm(status) !== APPROVED ? status : undefined,
        // The report this approval was given on; if its row has no PDF, the plan's latest report.
        link: kind === 'planApproval' ? plans.get(id)?.link : result?.link ?? (planId ? reports.get(planId) : undefined),
      });
    }
  };
  approvals('planApproval', rows.testPlanApproval);
  approvals('resultApproval', rows.resultPlanApproval);

  /** Approvers of the row's current stage, unless that stage is already approved or the row is closed. */
  const waitingAt = (r: RawTableRow, kind: 'plan' | 'result', stageCol: string, stagesCol: string, statusCol: string, title: string, planId: string, reached: number | null, link?: string) => {
    const id = clean(col(r, 'D0'));
    const stage = clean(col(r, stageCol));
    if (!stage || norm(stage) === 'none' || CLOSED.test(clean(col(r, statusCol)))) return;
    const key = `${kind === 'plan' ? 'planApproval' : 'resultApproval'}|${id}`;
    if (approvedStages.has(`${key}|${norm(stage)}`)) return;
    const since = lastApproval.get(key) ?? reached;
    for (const email of new Set(stageMap(col(r, stagesCol)).get(norm(stage)) ?? [])) {
      pending.push({ id: `${kind}:${r._id}:${norm(email)}`, item: `${kind}:${r._id}`, kind, title, planId: planId || undefined, stage, since, who: email, link });
    }
  };

  for (const r of rows.testPlan ?? []) {
    const id = clean(col(r, 'D0'));
    const at = time(col(r, 'D7')) ?? epoch(r.createdAt);
    const item = { title: clean(col(r, 'D2')) || id || 'Unnamed plan', planId: id || undefined, detail: clean(col(r, 'D4')) || undefined };
    add('planRequested', r, at, col(r, 'D21'), item);
    add('planOperator', r, at, col(r, 'D20'), item);
    waitingAt(r, 'plan', 'D14', 'D19', 'D13', item.title, id, at, webLink(col(r, 'D1')));
  }
  for (const r of rows.resultPlan ?? []) {
    const id = clean(col(r, 'D0'));
    const at = time(col(r, 'D4')) ?? epoch(r.createdAt);
    const title = clean(col(r, 'D13')) || id || 'Unnamed result report';
    const planId = clean(col(r, 'D1'));
    add('resultRequested', r, at, col(r, 'D8'), { title, planId: planId || undefined, detail: clean(col(r, 'D10')) || undefined });
    waitingAt(r, 'result', 'D6', 'D7', 'D5', title, planId, at, webLink(col(r, 'D2')));
  }
  for (const r of rows.resultUpload ?? []) {
    const planId = clean(col(r, 'D1'));
    add('resultUpload', r, time(col(r, 'D27')) ?? epoch(r.createdAt), col(r, 'D29'), {
      title: clean(col(r, 'D2')) || clean(col(r, 'D0')) || 'Unnamed test item',
      planId: planId || undefined,
      detail: clean(col(r, 'D3')) || undefined,
    });
  }
  return { activities, pending, skipped };
}
