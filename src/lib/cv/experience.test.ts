import { expect, it } from 'vitest';
import { byYear, cleanChoices, everyStep, experienceOf, type ExperienceFacts } from './experience';
import type { History } from './history';

const at = (y: number, m: number, d = 1) => Date.UTC(y, m - 1, d, 12);
const site = (name: string, since: number, kind: 'Q-App' | 'website' = 'Q-App') => ({ kind, name, since, latest: since });

const history = (over: Partial<History> = {}): History => ({
  made: 1200,
  families: {},
  months: new Map(),
  activeDays: 80,
  lastActive: at(2026, 6),
  oldest: at(2024, 3),
  peers: [],
  peerTotals: { in: 0, out: 0, both: 0 },
  names: [
    { name: 'ada', at: at(2024, 3, 2), how: 'registered' },
    { name: 'lane', at: at(2025, 3), how: 'bought' },
    { name: 'sold', at: at(2025, 4), how: 'registered' },
  ],
  firstName: { name: 'ada', at: at(2024, 3, 2), how: 'registered' },
  groupsStarted: [
    { name: 'Readers', at: at(2025, 1) },
    { name: 'Writers', at: at(2025, 6) },
    { name: 'Small', at: at(2025, 7) },
  ],
  assetsIssued: [{ id: 96, name: 'ADA', at: at(2025, 8) }],
  minterAdminAt: null,
  ...over,
});

const group = (id: number, name: string, members: number) => ({ id, name, members, ownerName: 'ada', owner: true, admin: true });
const facts = (over: Partial<ExperienceFacts> = {}): ExperienceFacts => ({
  name: 'ada',
  standing: { level: 3, blocksMinted: 72_100, minter: true, minterAdmin: false, joinedMinterAt: at(2025, 5) },
  firstSeen: at(2024, 3),
  history: history(),
  capped: false,
  owned: ['ada', 'lane'],
  holdings: null,
  groups: [group(5, 'Readers', 12), group(6, 'Writers', 90), group(7, 'Small', 2)],
  work: {
    sites: [1, 2, 3, 4, 5, 6].map((m) => site(`Q-${m}`, at(2026, m))),
    apps: [
      { app: 'Q-Tube', on: 'Q-Tube', logo: 'Q-Tube', one: 'video', many: 'videos', count: 14, since: at(2024, 6), latest: at(2026, 1), name: 'ada' },
      { app: 'Torq', on: 'Torq', logo: 'Torq', one: 'post', many: 'posts', count: 14, since: at(2024, 7), latest: at(2026, 1), name: 'ada' },
    ],
    byName: new Map([['lane', 9]]),
    total: 34,
  },
  ...over,
});
const titles = (f: ExperienceFacts, chosen: Parameters<typeof experienceOf>[1] = null) => experienceOf(f, chosen).steps.map((s) => s.title);

it('shows the milestones, the first site and the newest three, the biggest groups and the first piece of work', () => {
  expect(titles(facts())).toEqual([
    'Published the Q-App Q-6',
    'Published the Q-App Q-5',
    'Published the Q-App Q-4',
    'Published the Q-App Q-1',
    'Started the group Writers',
    'Joined the MINTER group',
    'Started the group Readers',
    'First video on Q-Tube',
    'First name registered: ada',
    'First seen on Qortal',
  ]);
});

it('has the rest for a reader who asks, but the names, which have their own list', () => {
  const { steps, all } = experienceOf(facts(), null);
  const more = all.filter((s) => !steps.some((x) => x.key === s.key)).map((s) => s.title);
  expect(more).toEqual(['Published the Q-App Q-3', 'Published the Q-App Q-2', 'Created the Q-Asset ADA', 'Started the group Small', 'First post on Torq']);
});

it('shows everything when that is little, with nothing left to ask for', () => {
  const work = facts().work!;
  // 9 steps besides the sites: 3 milestones, 3 groups, an asset, and the first in 2 apps.
  const withSites = (n: number, over: Partial<ExperienceFacts> = {}) =>
    experienceOf(facts({ work: { ...work, sites: work.sites.slice(0, n) }, ...over }), null);
  const little = withSites(3);
  expect(little.steps).toHaveLength(12);
  expect(little.all).toEqual(little.steps);
  expect(little.steps.map((s) => s.title)).toEqual(expect.arrayContaining(['Created the Q-Asset ADA', 'Started the group Small', 'First post on Torq']));
  // Its other names stay in their own list, and don't count.
  expect(little.steps.some((s) => s.kind === 'name')).toBe(false);
  const more = withSites(4);
  expect([more.steps.length, more.all.length]).toEqual([10, 13]);
});

it('leaves what an owner chose as it is, however little there is', () => {
  const { steps, all } = experienceOf(facts({ work: null }), [{ key: 'first', note: '' }]);
  expect(steps.map((s) => s.key)).toEqual(['first']);
  expect(all).toHaveLength(7);
});

it('gives the first name with its exact time, and the primary one too when it is another', () => {
  const named = (name: string) =>
    experienceOf(facts({ name }), null)
      .steps.filter((s) => s.exact)
      .map((s) => s.title);
  expect(named('ada')).toEqual(['First name registered: ada', 'First seen on Qortal']);
  expect(named('lane')).toEqual(['Bought the name lane', 'First name registered: ada', 'First seen on Qortal']);
});

it('names a Minter Admin only while they are one', () => {
  const h = history({ minterAdminAt: at(2026, 9) });
  const admin = { ...facts().standing!, minterAdmin: true };
  expect(everyStep(facts({ history: h })).some((s) => s.key === 'admin')).toBe(false);
  expect(titles(facts({ history: h, standing: admin }))[0]).toBe('Became a Minter Admin');
});

it('shows just what the owner chose, by date, with their words', () => {
  const chosen = [
    { key: 'group:7', note: 'Where it began' },
    { key: 'app:Q-2', note: '' },
    { key: 'name:lane', note: '' },
    { key: 'asset:96', note: '' },
    { key: 'name:sold', note: 'Not mine any more' },
  ];
  const { steps, all } = experienceOf(facts(), chosen);
  expect(steps.map((s) => [s.title, s.note])).toEqual([
    ['Published the Q-App Q-2', undefined],
    ['Created the Q-Asset ADA', undefined],
    ['Started the group Small', 'Where it began'],
    ['Bought the name lane', undefined],
  ]);
  // The rest is there for who asks, with the same words, but no name it didn't choose.
  expect(all).toHaveLength(16);
  expect(all.filter((s) => s.note).map((s) => s.key)).toEqual(['group:7']);
  expect(all.filter((s) => s.kind === 'name').map((s) => s.key)).toEqual(['name:lane']);
});

it('goes back to its own choice when nothing the owner chose is left', () => {
  expect(titles(facts(), [{ key: 'name:sold', note: '' }])).toEqual(titles(facts()));
});

it('puts a year on both sides in turn, from the left, and years with one step on alternating sides', () => {
  const steps = [2026, 2026, 2026, 2025, 2024, 2023, 2021, 2021].map((y, i) => ({ ...everyStep(facts())[0]!, key: `${i}`, at: at(y, 6) }));
  const years = byYear(steps).map((y) => `${y.year} ${y.items.map((x) => (x.left ? 'L' : 'R')).join('')}`);
  expect(years).toEqual(['2026 LRL', '2025 R', '2024 L', '2023 R', '2021 LR']);
  expect(byYear(steps).flatMap((y) => y.items.map((x) => x.i))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(byYear([])).toEqual([]);
});

it('reads choices whatever is published in their place', () => {
  expect([undefined, null, 'x', {}, [], [null, 5, { key: '' }, { key: 7 }, { key: 'x'.repeat(200) }]].map(cleanChoices)).toEqual(Array(6).fill(null));
  expect(cleanChoices([{ key: 'first', note: ' a\n\u202eb ' }, { key: 'first', note: 'again' }, { key: 'admin', note: 5 }])).toEqual([
    { key: 'first', note: 'a b' },
    { key: 'admin', note: '' },
  ]);
  const long = cleanChoices(Array.from({ length: 40 }, (_, i) => ({ key: `app:${i}`, note: 'x'.repeat(500) })))!;
  expect([long.length, long[0]!.note.length]).toEqual([15, 100]);
});
