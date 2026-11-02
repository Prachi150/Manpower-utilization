import { describe, expect, it } from 'vitest';
import { buildPeople, contactStats, makeMatcher, type ContactRecord, type PeopleConfig } from './people';

// Made-up people only. ".example" domains never belong to real companies.
const cfg: PeopleConfig = { includeEmailDomains: ['lab.example'], excludeContactIds: [], aliases: {}, departments: {} };
const contact = (c: Partial<ContactRecord> & { id: string }): ContactRecord => ({
  name: '',
  emails: [],
  department: '',
  jobTitle: '',
  created: 0,
  ...c,
});

describe('buildPeople', () => {
  it('keeps only contacts with an email in an included domain, and drops excluded IDs', () => {
    const people = buildPeople(
      [
        contact({ id: 'a', name: 'Asha Verma', emails: ['Asha.Verma@Lab.Example'] }),
        contact({ id: 'b', name: 'Vendor Person', emails: ['vendor@other.example'] }),
        contact({ id: 'c', name: 'No Email' }),
        contact({ id: 'd', name: 'Left Company', emails: ['left@lab.example'] }),
      ],
      { ...cfg, excludeContactIds: ['d'] },
    );
    expect(people.map((p) => p.id)).toEqual(['a']);
    expect(people[0].emails).toEqual(['asha.verma@lab.example']);
  });

  it('merges contacts that share any email, even through a chain, taking name and department from the record with a Department', () => {
    const people = buildPeople(
      [
        contact({ id: 'old', name: 'Meera', emails: ['m.iyer@lab.example'], created: 1 }),
        contact({ id: 'new', name: 'Meera Iyer', emails: ['meera.iyer@lab.example', 'm.iyer@lab.example'], department: 'REF R&D', created: 5 }),
        contact({ id: 'third', name: 'M Iyer', emails: ['meera.iyer@lab.example'], created: 9 }),
      ],
      cfg,
    );
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ id: 'new', name: 'Meera Iyer', department: 'REF R&D', contactIds: ['new', 'old', 'third'] });
    expect(people[0].emails).toEqual(['m.iyer@lab.example', 'meera.iyer@lab.example']);
  });

  it('without any Department, the older record wins', () => {
    const [p] = buildPeople(
      [contact({ id: 'later', name: 'Ravi Kumar', emails: ['ravi@lab.example'], created: 9 }), contact({ id: 'first', name: 'Ravi', emails: ['ravi@lab.example'], created: 1 })],
      cfg,
    );
    expect(p).toMatchObject({ id: 'first', name: 'Ravi', department: 'Not set' });
  });

  it('department: override, else Department, else jobTitle, else "Not set"; invisible characters removed', () => {
    const people = buildPeople(
      [
        contact({ id: 'a', name: 'A One', emails: ['a@lab.example'], department: '⁠TL Lab' }),
        contact({ id: 'b', name: 'B Two', emails: ['b@lab.example'], jobTitle: 'Team Leader' }),
        contact({ id: 'c', name: 'C Three', emails: ['c@lab.example'] }),
        contact({ id: 'd', name: 'D Four', emails: ['d@lab.example'], department: 'Admin' }),
      ],
      { ...cfg, departments: { d: 'QA Lab' } },
    );
    expect(Object.fromEntries(people.map((p) => [p.id, p.department]))).toEqual({ a: 'TL Lab', b: 'Team Leader', c: 'Not set', d: 'QA Lab' });
  });

  it('excluded domains drop contacts whose emails are all there (e.g. Faclon); contacts without email stay without an allow-list', () => {
    const all = [
      contact({ id: 'lab', name: 'Lab Person', emails: ['lab@lab.example'] }),
      contact({ id: 'vendor', name: 'Vendor Staff', emails: ['v@vendor.example'] }),
      contact({ id: 'both', name: 'Two Hats', emails: ['x@vendor.example', 'x@other.example'] }),
      contact({ id: 'none', name: 'No Email' }),
      contact({ id: 'gmail', name: 'Personal Mail', emails: ['someone@mail.example'] }),
      contact({ id: 'dup', name: 'Lab Person', emails: ['LAB@lab.example'] }),
    ];
    const open = { ...cfg, includeEmailDomains: [], excludeEmailDomains: ['vendor.example'] };
    const people = buildPeople(all, open);
    expect(people.map((p) => p.id).sort()).toEqual(['both', 'gmail', 'lab', 'none']);
    expect(contactStats(all, open, people)).toEqual({ contacts: 6, people: 4, leftOut: { 'excluded domain': 1 }, merged: 1 });
    // An allow-list still leaves out everyone else, including contacts without email.
    const strict = buildPeople(all, cfg);
    expect(strict.map((p) => p.id)).toEqual(['lab']);
    expect(contactStats(all, cfg, strict)).toEqual({ contacts: 6, people: 1, leftOut: { 'outside included domains': 4 }, merged: 1 });
  });

  it('collapses spaces in names (whole name often in "first", last name " ")', () => {
    const [p] = buildPeople([contact({ id: 'a', name: '  Kiran   Das ', emails: ['k@lab.example'] })], cfg);
    expect(p).toMatchObject({ name: 'Kiran Das', initials: 'KD' });
  });
});

describe('makeMatcher', () => {
  const people = buildPeople(
    [
      contact({ id: 'asha', name: 'Asha Verma', emails: ['asha.verma@lab.example'] }),
      contact({ id: 'ravi', name: 'Ravi', emails: ['ravi@lab.example'] }),
      contact({ id: 'neha1', name: 'Neha Gupta', emails: ['neha.g@lab.example'] }),
      contact({ id: 'neha2', name: 'Neha Rao', emails: ['neha.r@lab.example'] }),
      contact({ id: 'sam1', name: 'Sam Lee', emails: ['sam1@lab.example'] }),
      contact({ id: 'sam2', name: 'Sam Lee', emails: ['sam2@lab.example'] }),
      contact({ id: 'kiran', name: 'Kiran Das', emails: ['kiran@lab.example', 'kd@lab.example'] }),
      contact({ id: 'kiran-dup', name: 'K Das', emails: ['kd@lab.example'] }),
    ],
    cfg,
  );
  const who = (raw: string, aliases: Record<string, string> = {}) => {
    const m = makeMatcher(people, aliases)(raw);
    return 'person' in m ? m.person.id : m.reason;
  };

  it('matches an email in any case', () => expect(who(' Asha.Verma@LAB.example ')).toBe('asha'));
  it('matches an exact full name', () => expect(who('asha  verma')).toBe('asha'));
  it('matches a first name only when exactly one person has it', () => {
    expect(who('Asha')).toBe('asha');
    expect(who('Neha')).toBe('ambiguous');
  });
  it('a single-word full name wins over the first-name step', () => expect(who('Ravi')).toBe('ravi'));
  it('two people with the same full name are ambiguous, never the first one', () => expect(who('Sam Lee')).toBe('ambiguous'));
  it('an unknown value, an email not in the contacts and a blank are unmatched', () => {
    expect(who('Unknown Person')).toBe('no match');
    expect(who('someone@other.example')).toBe('no match');
    expect(who('   ')).toBe('blank');
  });
  it('an alias resolves a value, including to a merged contact, and a bad alias target is reported', () => {
    expect(who('Neha', { neha: 'neha2' })).toBe('neha2');
    expect(who('KD', { kd: 'kiran-dup' })).toBe('kiran');
    expect(who('Neha', { Neha: 'nobody' })).toBe('alias target unknown');
  });
  it('ignores invisible characters in the typed value', () => expect(who('​Asha Verma⁠')).toBe('asha'));
});
