import { describe, expect, it } from 'vitest';
import { monthIndex, type History } from './history';
import { experienceOf, list, periodsOf, profileOf, skillsOf, type CvFacts } from './profile';

const at = (y: number, m: number, d = 1) => Date.UTC(y, m - 1, d, 12);
const NOW = at(2026, 6, 15);

const history = (over: Partial<History> = {}): History => ({
  made: 1200,
  families: { publishing: 900, payments: 290, other: 10 },
  months: new Map([[monthIndex(at(2024, 3)), 1200]]),
  activeDays: 80,
  lastActive: at(2026, 6),
  oldest: at(2024, 3),
  peers: [],
  peerTotals: { in: 0, out: 0, both: 0 },
  names: [{ name: 'ada', at: at(2024, 3, 2), how: 'registered' }],
  firstName: null,
  groupsStarted: [{ name: 'Readers', at: at(2025, 1) }],
  minterAdminAt: null,
  ...over,
});

const facts = (over: Partial<CvFacts> = {}): CvFacts => ({
  name: 'ada',
  standing: { level: 3, blocksMinted: 72_100, minter: true, minterAdmin: false, joinedMinterAt: at(2025, 5) },
  firstSeen: at(2024, 3),
  history: history(),
  capped: false,
  groups: [
    { id: 5, name: 'Readers', members: 12, ownerName: 'ada', owner: true, admin: true },
    { id: 694, name: 'MINTER', members: 600, ownerName: '', owner: false, admin: false },
  ],
  work: {
    sites: [{ kind: 'Q-App', name: 'Q-Ada', since: at(2025, 2), latest: at(2025, 2) }],
    apps: [{ app: 'Q-Tube', on: 'Q-Tube', logo: 'Q-Tube', one: 'video', many: 'videos', count: 14, since: at(2024, 6), latest: at(2026, 1), name: 'ada' }],
    byName: new Map(),
    total: 15,
  },
  ...over,
});

describe('profileOf', () => {
  it('says what is on record, in plain sentences', () => {
    expect(profileOf(facts(), NOW)).toBe(
      'ada has been on Qortal since Mar 2024 (2 years and 3 months) and has made 1,200 transactions on 80 different days. ' +
        'They run the Q-App Q-Ada. They have published 14 videos on Q-Tube. They are in 2 groups and run Readers. ' +
        'They have minted 72,100 blocks and are at level 3.',
    );
  });

  it('says "at least" when only the newest transactions were read', () => {
    expect(profileOf(facts({ capped: true }), NOW)).toContain('at least 1,200 transactions on at least 80 different days');
  });

  it('reads well for an account with no name and little on record', () => {
    const quiet = facts({
      name: '',
      groups: [],
      work: { sites: [], apps: [], byName: new Map(), total: 0 },
      standing: { level: 0, blocksMinted: 0, minter: false, minterAdmin: false, joinedMinterAt: null },
      history: history({ made: 1, activeDays: 1 }),
    });
    expect(profileOf(quiet, NOW)).toBe(
      'This account has been on Qortal since Mar 2024 (2 years and 3 months) and has made 1 transaction.',
    );
  });

  it('leaves out what was not read, and says nothing when nothing was', () => {
    expect(profileOf(facts({ history: null, firstSeen: null, work: null, groups: null }), NOW)).toBe(
      'ada has minted 72,100 blocks and is at level 3.',
    );
    expect(profileOf(facts({ history: null, firstSeen: null, work: null, groups: null, standing: null }), NOW)).toBe('');
  });
});

describe('experienceOf', () => {
  it('goes from the newest to the first seen', () => {
    expect(experienceOf(facts()).map((s) => s.title)).toEqual([
      'Joined the MINTER group',
      'Published the Q-App Q-Ada',
      'Started the group Readers',
      'First video published',
      'Registered the name ada',
      'First seen on Qortal',
    ]);
  });

  it('gives the first name with its exact time, and the primary one too when it is another', () => {
    const first = { name: 'ada', at: at(2024, 3, 2), how: 'registered' as const };
    const later = { name: 'lane', at: at(2025, 3), how: 'bought' as const };
    const titles = (name: string) =>
      experienceOf(facts({ name, history: history({ names: [first, later], firstName: first }) }))
        .filter((s) => s.mark && 'icon' in s.mark && ['badge', 'flag'].includes(s.mark.icon))
        .map((s) => [s.title, Boolean(s.exact)]);
    expect(titles('ada')).toEqual([['First name registered: ada', true], ['First seen on Qortal', true]]);
    expect(titles('lane')).toEqual([
      ['Bought the name lane', true],
      ['First name registered: ada', true],
      ['First seen on Qortal', true],
    ]);
  });

  it('names a Minter Admin only while they are one', () => {
    const h = history({ minterAdminAt: at(2026, 1) });
    const admin = { ...facts().standing!, minterAdmin: true };
    expect(experienceOf(facts({ history: h })).some((s) => s.key === 'admin')).toBe(false);
    expect(experienceOf(facts({ history: h, standing: admin }))[0]!.title).toBe('Became a Minter Admin');
  });
});

it('skills are shares of what the account did, without "Other"', () => {
  expect(skillsOf(history()).map((s) => [s.label, s.share])).toEqual([
    ['Publishing', 0.75],
    ['Payments', 290 / 1200],
  ]);
});

describe('periodsOf', () => {
  const since = (y: number, m: number) => history({ months: new Map([[monthIndex(at(y, m)), 5]]) });
  it('uses months, then quarters, then years, and always reaches now', () => {
    expect(periodsOf(since(2026, 1), NOW)).toMatchObject({ unit: 'month', periods: { length: 6 } });
    const quarters = periodsOf(since(2022, 2), NOW);
    expect(quarters.unit).toBe('quarter');
    expect(quarters.periods[0]).toMatchObject({ start: Date.UTC(2022, 0, 1), count: 5 });
    expect(quarters.periods.at(-1)!.end).toBeGreaterThan(NOW);
    expect(periodsOf(since(2010, 1), NOW).unit).toBe('year');
  });
});

it('lists read as English', () => {
  expect([list([]), list(['a']), list(['a', 'b']), list(['a', 'b', 'c'])]).toEqual(['', 'a', 'a and b', 'a, b and c']);
});
