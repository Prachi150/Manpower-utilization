import { describe, expect, it } from 'vitest';
import { latestReportLinks, toRtmsWork, type RawTableRow } from './rtms';

// Made-up rows in the recorded getRows3 shape (iosense.md §2.3). ".example" domains only.
const T = Date.parse('2026-10-28T06:00:00Z');
const H = 3_600_000;
const row = (id: string, data: Record<string, unknown>, createdAt: number | null = T): RawTableRow => ({
  _id: id,
  createdAt: createdAt == null ? null : new Date(createdAt).toISOString(),
  data,
});
const stages = { 'Lab PIC': [{ email: 'Lab.Pic@lab.example', name: 'x' }], 'Product Incharge': [{ email: 'pi@lab.example', name: 'y' }, { email: 'pi2@lab.example', name: 'z' }] };

describe('toRtmsWork', () => {
  it('turns approvals, uploads, plans and result requests into dated work items, with plan names joined in', () => {
    const { activities, skipped } = toRtmsWork({
      testPlan: [row('tp1', { D0: 'LG_REL_X_1', D2: 'Door test plan', D4: 'Door gasket', D7: T - 48 * H, D20: 'op@lab.example', D21: 'req@lab.example', D14: 'None' })],
      testPlanApproval: [
        row('a1', { D0: 'LG_REL_X_1', D1: 'Lab PIC', D3: 'APPROVED', D4: 'lab.pic@lab.example' }, T - 24 * H),
        row('a2', { D0: 'LG_REL_X_9', D1: 'R&D TL', D3: 'REJECTED', D4: 'tl@lab.example' }),
      ],
      resultPlan: [row('rp1', { D0: 'RES_1', D1: 'LG_REL_X_1', D4: String(T - 2 * H), D8: 'req@lab.example', D13: 'Door test plan', D6: '' })],
      resultPlanApproval: [row('ra1', { D0: 'RES_1', D1: 'HOD', D3: 'APPROVED', D4: 'hod@lab.example' })],
      resultUpload: [
        row('ru1', { D0: 'ITEM_1', D1: 'LG_REL_X_1', D2: 'Salt spray', D29: 'tech@lab.example', D27: '' }),
        row('ru2', { D0: 'ITEM_2', D2: 'No date', D29: 'tech@lab.example' }, null),
      ],
    });
    const byId = Object.fromEntries(activities.map((a) => [a.id.split(':').slice(0, 2).join(':'), a]));
    expect(byId['planApproval:a1']).toMatchObject({ title: 'Door test plan', planId: 'LG_REL_X_1', stage: 'Lab PIC', at: T - 24 * H, who: 'lab.pic@lab.example' });
    expect(byId['planApproval:a2']).toMatchObject({ title: 'LG_REL_X_9', detail: 'REJECTED' });
    expect(byId['resultApproval:ra1']).toMatchObject({ title: 'Door test plan', planId: 'LG_REL_X_1', stage: 'HOD' });
    expect(byId['planRequested:tp1']).toMatchObject({ at: T - 48 * H, who: 'req@lab.example', detail: 'Door gasket' });
    expect(byId['planOperator:tp1']).toMatchObject({ who: 'op@lab.example' });
    expect(byId['resultRequested:rp1']).toMatchObject({ at: T - 2 * H, title: 'Door test plan' });
    expect(byId['resultUpload:ru1']).toMatchObject({ at: T, title: 'Salt spray', planId: 'LG_REL_X_1' });
    expect(skipped).toBe(1); // ru2 has no date at all
  });

  it("lists the current stage's approvers as waiting, matching stage labels in any case, since the last approval", () => {
    const { pending } = toRtmsWork({
      testPlan: [row('tp1', { D0: 'P1', D2: 'Plan one', D7: T - 72 * H, D13: 'Test Plan Under Approval : Product incharge', D14: 'Product incharge', D19: stages })],
      testPlanApproval: [row('a1', { D0: 'P1', D1: 'Lab PIC', D3: 'APPROVED', D4: 'lab.pic@lab.example' }, T - 24 * H)],
    });
    expect(pending).toEqual([
      { id: 'plan:tp1:pi@lab.example', item: 'plan:tp1', kind: 'plan', title: 'Plan one', planId: 'P1', stage: 'Product incharge', since: T - 24 * H, who: 'pi@lab.example' },
      { id: 'plan:tp1:pi2@lab.example', item: 'plan:tp1', kind: 'plan', title: 'Plan one', planId: 'P1', stage: 'Product incharge', since: T - 24 * H, who: 'pi2@lab.example' },
    ]);
  });

  it('nothing waits once the current stage is approved, the row is closed, or there is no stage; stages may arrive as a JSON string', () => {
    const plan = (id: string, extra: Record<string, unknown>) => row(id, { D0: id, D2: id, D7: T, D14: 'Lab PIC', D19: JSON.stringify(stages), ...extra });
    const { pending } = toRtmsWork({
      testPlan: [plan('done', {}), plan('closed', { D13: 'Rejected' }), plan('nostage', { D14: '' }), plan('open', {})],
      testPlanApproval: [row('a1', { D0: 'done', D1: 'lab pic', D3: 'APPROVED', D4: 'lab.pic@lab.example' })],
      resultPlan: [row('r1', { D0: 'R1', D13: 'Report one', D4: T, D6: 'HOD', D7: { HOD: [{ email: 'hod@lab.example' }] } })],
    });
    expect(pending.map((p) => p.id)).toEqual(['plan:open:lab.pic@lab.example', 'result:r1:hod@lab.example']);
    expect(pending[0].since).toBe(T); // no approval yet: since the plan was uploaded
  });

  it("links a waiting plan's file (D1) and a waiting report's PDF (D2), and ignores cells that are not web links", () => {
    const pdf = 'http://10.102.120.46:9000/faclonreports/test-plan-report-P1.pdf';
    const { pending } = toRtmsWork({
      testPlan: [
        row('tp1', { D0: 'P1', D1: ' https://files.example/P1.xlsx ', D7: T, D14: 'Lab PIC', D19: stages }),
        row('tp2', { D0: 'P2', D1: 'LG_REL_X_2', D7: T, D14: 'Lab PIC', D19: stages }),
      ],
      resultPlan: [
        row('r1', { D0: 'R1', D2: pdf, D4: T, D6: 'HOD', D7: { HOD: [{ email: 'hod@lab.example' }] } }),
        row('r2', { D0: 'R2', D2: '.', D4: T, D6: 'HOD', D7: { HOD: [{ email: 'hod@lab.example' }] } }),
      ],
    });
    expect(pending.map((p) => p.link)).toEqual(['https://files.example/P1.xlsx', undefined, pdf, undefined]);
  });
});

describe('latestReportLinks', () => {
  const pdf = (n: string) => `http://reports.example/test-plan-report-${n}.pdf`;
  it("keeps each plan's newest report, matching the plan ID exactly and skipping rows without a link", () => {
    const links = latestReportLinks([
      row('r1', { D1: 'LG_REL_X_975', D2: pdf('old'), D4: T - 48 * H }),
      row('r2', { D1: 'LG_REL_X_975', D2: pdf('new'), D4: T - 2 * H }),
      row('r3', { D1: 'LG_REL_X_975', D2: '.', D4: T }), // newest request, no PDF yet
      row('r4', { D1: 'LG_REL_X_9750', D2: pdf('other'), D4: T }), // a longer ID that a partial search would also return
      row('r5', { D1: ' LG_REL_Y_1 ', D2: pdf('y') }, T - H), // no D4: createdAt
    ]);
    expect(links.get('LG_REL_X_975')).toBe(pdf('new'));
    expect(links.get('LG_REL_X_9750')).toBe(pdf('other'));
    expect(links.get('LG_REL_Y_1')).toBe(pdf('y'));
    expect(links.size).toBe(3);
  });
});

describe('approval links', () => {
  const pdf = (n: string) => `http://reports.example/test-plan-report-${n}.pdf`;
  it('links a result approval to the report it was given on, else the plan’s latest report; a plan approval to the plan file', () => {
    const { activities } = toRtmsWork({
      testPlan: [row('tp1', { D0: 'LG_REL_X_1', D1: 'https://files.example/P1.xlsx', D2: 'Plan one' }), row('tp2', { D0: 'LG_REL_X_2', D1: '.', D2: 'Plan two' })],
      testPlanApproval: [
        row('pa1', { D0: 'LG_REL_X_1', D1: 'Lab PIC', D3: 'APPROVED', D4: 'a@lab.example' }),
        row('pa2', { D0: 'LG_REL_X_2', D1: 'Lab PIC', D3: 'APPROVED', D4: 'a@lab.example' }),
      ],
      resultPlan: [
        row('rp1', { D0: 'RES_1', D1: 'LG_REL_X_1', D2: pdf('v1'), D4: T - 48 * H }),
        row('rp2', { D0: 'RES_2', D1: 'LG_REL_X_1', D2: pdf('v2'), D4: T - 2 * H }),
        row('rp3', { D0: 'RES_3', D1: 'LG_REL_X_1', D2: '.', D4: T - H }),
      ],
      resultPlanApproval: [
        row('ra1', { D0: 'RES_1', D1: 'HOD', D3: 'APPROVED', D4: 'hod@lab.example' }),
        row('ra3', { D0: 'RES_3', D1: 'HOD', D3: 'APPROVED', D4: 'hod@lab.example' }),
      ],
    });
    const link = (id: string) => activities.find((a) => a.id.startsWith(`${id}:`))?.link;
    expect(link('resultApproval:ra1')).toBe(pdf('v1')); // the older report it approved, not the latest
    expect(link('resultApproval:ra3')).toBe(pdf('v2')); // its row has no PDF: the plan's latest
    expect(link('planApproval:pa1')).toBe('https://files.example/P1.xlsx');
    expect(link('planApproval:pa2')).toBeUndefined();
  });
});
