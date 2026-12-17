'use client';
import { useMemo } from 'react';
import type { DashboardSettings, FormPerson } from '@/lib/dashboardSettings';
import { formLabel } from '@/lib/otherWork';
import { makeMatcher } from '@/lib/people';
import { byDepartment } from '@/lib/workforce';
import type { Person } from '@/types/workforce';
import { Section } from './ui';

type OtherWork = DashboardSettings['otherWork'];

const inputBase = 'rounded-md border px-2 py-1 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200';

/**
 * The manpower form's people dropdown, and who each value is on the dashboard. The form stores a
 * value per person ("yadwinderSingh"); the dashboard ties it to a contact by the name the form
 * shows, or by the contact picked here when the name finds no one or two people. A row per
 * dropdown value: add one when a person is added to the form.
 */
export default function OtherWorkSection({ value, onChange, people, error }: { value: OtherWork; onChange: (v: OtherWork) => void; people: Person[]; error: string | null }) {
  const rows = value.people;
  const sorted = useMemo(() => [...people].sort((a, b) => byDepartment(a.department, b.department) || a.name.localeCompare(b.name)), [people]);
  const byId = useMemo(() => new Map(people.flatMap((p) => p.contactIds.map((id) => [id, p] as const))), [people]);
  // How the dashboard would tie the label to a person when no contact is picked.
  const match = useMemo(() => makeMatcher(people, {}), [people]);
  const set = (i: number, patch: Partial<FormPerson>) => onChange({ ...value, people: rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const remove = (i: number) => onChange({ ...value, people: rows.filter((_, k) => k !== i) });
  const add = () => onChange({ ...value, people: [...rows, { value: '', label: '', contactId: '' }] });

  const outcome = (r: FormPerson): { text: string; tone: 'ok' | 'warn' } => {
    if (r.contactId) {
      const p = byId.get(r.contactId);
      return p ? { text: `${p.name} (picked)`, tone: 'ok' } : { text: 'Picked contact is no longer in the lab list', tone: 'warn' };
    }
    if (!people.length) return { text: '—', tone: 'warn' };
    const label = r.label.trim() || formLabel(r.value, {});
    const m = match(label);
    if ('person' in m) return { text: `${m.person.name} (by name)`, tone: 'ok' };
    return { text: m.reason === 'ambiguous' ? 'Two or more people have this name: pick one' : m.reason === 'blank' ? 'Enter the value' : 'No contact has this name: pick one', tone: 'warn' };
  };

  return (
    <Section
      id="other-work"
      title="Manpower form: who is who"
      description="The form's people dropdown stores a value per person. Each value is tied to the contact with the name the form shows, or to the contact picked here."
      aside={
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800" aria-label="Form people">
          {rows.length} on the form
        </span>
      }
    >
      {error && (
        <p role="alert" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          The contact list could not be loaded ({error}), so contacts cannot be picked now. Values and names can still be edited and saved.
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-sm" aria-label="Manpower form people">
          <thead>
            <tr className="bg-slate-100 text-left text-xs font-bold text-slate-700">
              <th className="px-3 py-2">Value the form stores</th>
              <th className="px-3 py-2">Name on the form</th>
              <th className="px-3 py-2">Person on the dashboard</th>
              <th className="px-3 py-2">Tied to</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                  No form values yet. Add one for each person on the form&apos;s dropdown.
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const o = outcome(r);
              const n = i + 1;
              return (
                <tr key={i} aria-label={`Form person ${n}`}>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      aria-label={`Form person ${n} value`}
                      value={r.value}
                      placeholder="e.g. yadwinderSingh"
                      onChange={(e) => set(i, { value: e.target.value })}
                      className={`${inputBase} w-44 font-mono ${r.value.trim() ? 'border-slate-300 bg-white' : 'border-red-400 bg-red-50'}`}
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      aria-label={`Form person ${n} name`}
                      value={r.label}
                      placeholder={formLabel(r.value, {}) || 'e.g. Yadwinder Singh'}
                      onChange={(e) => set(i, { label: e.target.value })}
                      className={`${inputBase} w-44 border-slate-300 bg-white`}
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <select
                      aria-label={`Form person ${n} contact`}
                      value={byId.has(r.contactId) ? byId.get(r.contactId)!.id : r.contactId}
                      onChange={(e) => set(i, { contactId: e.target.value })}
                      className={`${inputBase} w-56 border-slate-300 bg-white`}
                    >
                      <option value="">Find by name</option>
                      {r.contactId && !byId.has(r.contactId) && <option value={r.contactId}>Unknown contact {r.contactId}</option>}
                      {sorted.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {p.department}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`px-3 py-1.5 text-xs ${o.tone === 'ok' ? 'text-emerald-800' : 'font-semibold text-amber-800'}`} aria-label={`Form person ${n} tied to`}>
                    {o.text}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <button type="button" onClick={() => remove(i)} aria-label={`Remove form person ${n}`} className="text-xs font-semibold text-slate-500 hover:text-red-700">
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={add} className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          + Add form value
        </button>
        <p className="text-xs text-slate-500">
          The value must be exactly what the form stores (its Data Source Values, right-hand column). A value the dashboard cannot tie to anyone is listed under Unmatched names.
        </p>
      </div>
    </Section>
  );
}
