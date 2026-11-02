import type { Person, UnmatchedReason } from '@/types/workforce';
import { clean, norm } from './text';

/** The contact fields this dashboard keeps. Phone numbers and other fields are dropped on arrival. */
export interface ContactRecord {
  id: string;
  name: string;
  emails: string[];
  /** Value of the Department custom column ('' when unset). */
  department: string;
  jobTitle: string;
  /** When the contact was created (epoch ms), for picking the older of two records. */
  created: number;
}

export interface PeopleConfig {
  /** Keep only contacts with an email in one of these domains. Empty = no allow-list (contacts without email stay). */
  includeEmailDomains: string[];
  /** Leave out contacts whose emails are all in these domains (e.g. Faclon staff). */
  excludeEmailDomains?: string[];
  excludeContactIds: string[];
  /** Raw inspector value → contact ID, maintained by LG for values that match no one. */
  aliases: Record<string, string>;
  /** Contact ID → department, overriding IOsense. */
  departments: Record<string, string>;
}

export const NOT_SET = 'Not set';

export function initialsOf(name: string): string {
  const words = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

const domainList = (list: readonly string[] | undefined) => (list ?? []).map((d) => norm(d).replace(/^@/, '')).filter(Boolean);
const inDomain = (email: string, domains: readonly string[]) => domains.some((d) => email.endsWith('@' + d));

export type LeftOutReason = 'excluded contact' | 'excluded domain' | 'outside included domains';

/** Why a contact is not a person on the dashboard, or null when it is kept. Emails must be normalised. */
function leftOut(c: { id: string; emails: string[] }, cfg: PeopleConfig): LeftOutReason | null {
  if (cfg.excludeContactIds.map(clean).includes(c.id)) return 'excluded contact';
  const excluded = domainList(cfg.excludeEmailDomains);
  if (excluded.length && c.emails.length && c.emails.every((e) => inDomain(e, excluded))) return 'excluded domain';
  const included = domainList(cfg.includeEmailDomains);
  if (included.length && !c.emails.some((e) => inDomain(e, included))) return 'outside included domains';
  return null;
}

const normalised = (contacts: readonly ContactRecord[]) => contacts.map((c) => ({ ...c, emails: [...new Set(c.emails.map(norm).filter(Boolean))] }));

/** Contacts → people counts, so the page can say why the contact list and the people shown differ. */
export interface ContactStats {
  contacts: number;
  people: number;
  leftOut: Partial<Record<LeftOutReason, number>>;
  /** Records folded into another record of the same person (shared email). */
  merged: number;
}

export function contactStats(contacts: readonly ContactRecord[], cfg: PeopleConfig, people: readonly Person[]): ContactStats {
  const leftOutCounts: ContactStats['leftOut'] = {};
  let kept = 0;
  for (const c of normalised(contacts)) {
    const why = leftOut(c, cfg);
    if (why) leftOutCounts[why] = (leftOutCounts[why] ?? 0) + 1;
    else kept++;
  }
  return { contacts: contacts.length, people: people.length, leftOut: leftOutCounts, merged: kept - people.length };
}

/**
 * Contacts → people: leave out excluded contacts and domains (e.g. Faclon staff), then merge contacts
 * that share any email. The record with a Department (else the older one) gives the name and department.
 * Contacts without an email are kept unless an allow-list of domains is set.
 */
export function buildPeople(contacts: readonly ContactRecord[], cfg: PeopleConfig): Person[] {
  const kept = normalised(contacts).filter((c) => !leftOut(c, cfg));

  // Union-find over contacts sharing an email (merges chains such as A–B, B–C into one person).
  const parent = kept.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const byEmail = new Map<string, number>();
  kept.forEach((c, i) => {
    for (const e of c.emails) {
      const j = byEmail.get(e);
      if (j == null) byEmail.set(e, i);
      else parent[find(i)] = find(j);
    }
  });
  const groups = new Map<number, typeof kept>();
  kept.forEach((c, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), c]));

  return [...groups.values()].map((group) => {
    const byAge = [...group].sort((a, b) => a.created - b.created);
    const primary = byAge.find((c) => clean(c.department)) ?? byAge[0];
    const override = group.map((c) => clean(cfg.departments[c.id])).find(Boolean);
    const department =
      override || clean(primary.department) || clean(primary.jobTitle) || byAge.map((c) => clean(c.jobTitle)).find(Boolean) || NOT_SET;
    const emails = [...new Set(group.flatMap((c) => c.emails))].sort();
    const name = clean(primary.name) || emails[0] || primary.id;
    return {
      id: primary.id,
      contactIds: group.map((c) => c.id).sort(),
      name,
      initials: initialsOf(name),
      emails,
      department,
    };
  });
}

export type MatchResult = { person: Person } | { reason: UnmatchedReason };

/**
 * Ties a test log's free-text inspector value to exactly one person, in the brief's order:
 * email → alias → exact full name → first name shared by no one else. Anything else is
 * unmatched: never guessed, never assigned to the first candidate.
 */
export function makeMatcher(people: readonly Person[], aliases: Record<string, string>) {
  const byContact = new Map<string, Person>();
  for (const p of people) for (const id of p.contactIds) byContact.set(id, p);
  const aliasMap = new Map(Object.entries(aliases).map(([raw, id]) => [norm(raw), clean(id)]));
  const firstWord = (p: Person) => norm(p.name).split(' ')[0];

  return (raw: string): MatchResult => {
    const v = norm(raw);
    if (!v) return { reason: 'blank' };
    if (v.includes('@')) {
      const hits = people.filter((p) => p.emails.includes(v));
      if (hits.length === 1) return { person: hits[0] };
      if (hits.length > 1) return { reason: 'ambiguous' };
    }
    if (aliasMap.has(v)) {
      const person = byContact.get(aliasMap.get(v)!);
      return person ? { person } : { reason: 'alias target unknown' };
    }
    const full = people.filter((p) => norm(p.name) === v);
    if (full.length === 1) return { person: full[0] };
    if (full.length > 1) return { reason: 'ambiguous' };
    if (!v.includes(' ') && !v.includes('@')) {
      const first = people.filter((p) => firstWord(p) === v);
      if (first.length === 1) return { person: first[0] };
      if (first.length > 1) return { reason: 'ambiguous' };
    }
    return { reason: 'no match' };
  };
}
