import { expect, it } from 'vitest';
import { packSnapshot, parseSnapshot, type Snapshot } from './snapshot';

const ADA = 'QAda111111111111111111111111111111';
const BEN = 'QBen111111111111111111111111111111';
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15);

const snapshot: Snapshot = {
  at: NOW,
  firstSeen: NOW - 900 * DAY,
  capped: false,
  history: {
    made: 1_200,
    families: { publishing: 900, payments: 300 },
    months: new Map([[24_314, 700], [24_315, 500]]),
    activeDays: 80,
    lastActive: NOW,
    oldest: NOW - 900 * DAY,
    peers: [
      { address: ADA, count: 5, received: 2, sent: 3 },
      { address: BEN, count: 2, received: 0, sent: 2 },
    ],
    peerTotals: { in: 0, out: 1, both: 1 },
    names: [
      { name: 'ada', at: NOW - 800 * DAY, how: 'registered' },
      { name: 'ada-shop', at: NOW - 60 * DAY, how: 'bought' },
    ],
    firstName: { name: 'old-ada', at: NOW - 850 * DAY, how: 'registered' },
    groupsStarted: [{ name: 'Readers', at: NOW - 100 * DAY }],
    assetsIssued: [{ id: 96, name: 'ADA', at: NOW - 90 * DAY }],
    minterAdminAt: null,
  },
  work: {
    sites: [{ kind: 'Q-App', name: 'Q-Ada', since: NOW - 50 * DAY, latest: NOW - 2 * DAY }],
    apps: [{ app: 'Q-Tube', on: 'Q-Tube', logo: 'Q-Tube', one: 'video', many: 'videos', count: 14, since: 5, latest: 9, name: 'ada' }],
    byName: new Map([['ada-shop', 90], ['ada', 14]]),
    total: 15,
  },
};
const published = (s = snapshot) => JSON.parse(JSON.stringify(packSnapshot(s, 'ada', { groups: [{ id: 5, name: 'Readers' }], names: ['ada', 'ada-shop'] }))) as Record<string, unknown>;

it('comes back as it was saved', () => {
  expect(parseSnapshot(published())).toEqual(snapshot);
});

it('never holds an amount of QORT', () => {
  const peers = snapshot.history.peers.map((p) => ({ ...p, qort: { in: 4_321, out: 8_765 } }));
  const copy = published({ ...snapshot, history: { ...snapshot.history, peers } });
  expect(JSON.stringify(copy)).not.toMatch(/4321|8765|qort/i);
  expect(parseSnapshot(copy)).toEqual(snapshot);
});

it('leaves out what a CV doesn’t show: names and groups it no longer owns', () => {
  const more = {
    ...snapshot,
    history: { ...snapshot.history, names: [...snapshot.history.names, { name: 'old-name', at: 5, how: 'registered' as const }] },
    work: { ...snapshot.work, byName: new Map([['old-name', 7], ['ada', 14]]) },
  };
  expect(JSON.stringify(packSnapshot(more, 'ada', { groups: [], names: ['ada'] }))).not.toMatch(/old-name|ada-shop|Readers/);
  expect(packSnapshot(more, 'ada', { groups: [], names: ['ada'] }).name?.name).toBe('ada');
});

it('opens a copy from before all the names were in it', () => {
  const old = published();
  for (const key of ['names', 'firstName', 'byName', 'assets']) delete old[key];
  expect(parseSnapshot(old)).toEqual({
    ...snapshot,
    history: { ...snapshot.history, names: snapshot.history.names.slice(0, 1), firstName: null, assetsIssued: [] },
    work: { ...snapshot.work, byName: new Map() },
  });
});

it('always keeps what the owner chose for the experience', () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ kind: 'Q-App' as const, name: `Q-${i}`, since: i + 1, latest: i + 1 }));
  const s = { ...snapshot, work: { ...snapshot.work, sites: many } };
  const owns = { groups: null, names: ['ada', 'ada-shop'] };
  const sites = (max: number, chosen: string[]) => packSnapshot(s, 'ada', owns, max, new Set(chosen)).sites.map((x) => x[1]);
  expect(sites(2, [])).toEqual(['Q-78', 'Q-79']);
  expect(sites(2, ['app:Q-0'])).toEqual(['Q-0', 'Q-79']);
  expect(sites(0, ['app:Q-0', 'web:Q-1'])).toEqual(['Q-0']);
  expect(packSnapshot(s, 'ada', owns, 0).names).toBeUndefined();
  expect(packSnapshot(s, 'ada', owns, 0, new Set(['name:ada-shop'])).names?.[0]?.[0]).toBe('ada-shop');
});

it('takes a site from an older copy as last updated when it was published', () => {
  const old = { ...published(), sites: [['app', 'Q-Ada', 5]] };
  expect(parseSnapshot(old)!.work.sites).toEqual([{ kind: 'Q-App', name: 'Q-Ada', since: 5, latest: 5 }]);
});

it('is nothing without a copy, or with something else in its place', () => {
  expect([undefined, null, 'x', 7, [], {}, { at: 'now' }].map(parseSnapshot)).toEqual(Array(7).fill(null));
});

it('takes nothing in it on trust', () => {
  const read = parseSnapshot({
    ...published(),
    made: -5,
    families: { publishing: 'lots', constructor: 9, payments: 4 },
    months: [[1, 5], [24_315, 5], [9_999_999, 5], ['x', 5], 7],
    peers: [['not an address', 1, 1, 2], [ADA, -4, 'x', 9], [BEN, 0, 3, 1]],
    peerTotals: 'none',
    sites: [['app', { a: 1 }, 5], ['app', 'Q-Ada\u202e', 'x']],
    apps: [['Not an app', 5, 1, 1, 'ada'], ['Torq', 2, 1, 1, 7]],
    works: null,
    name: { name: 5 },
    names: [['ok', 5, 'stolen'], ['no date', 0], [7, 7], 'x'],
    firstName: 'ada',
    byName: [['ok', 3], ['none', 0], [7, 7], ['odd', 'many']],
    started: [[{}, 1]],
  })!;
  expect(read.history.made).toBe(0);
  expect(read.history.families).toEqual({ payments: 4 });
  expect([...read.history.months]).toEqual([[24_315, 5]]);
  expect(read.history.peers).toEqual([{ address: BEN, received: 0, sent: 3, count: 3 }]);
  expect(read.history.peerTotals).toEqual({ in: 0, out: 1, both: 0 });
  expect(read.history.names).toEqual([{ name: 'ok', at: 5, how: 'registered' }]);
  expect(read.history.firstName).toBeNull();
  expect([...read.work.byName]).toEqual([['ok', 3]]);
  expect(read.history.groupsStarted).toEqual([]);
  expect(read.work.sites).toEqual([{ kind: 'Q-App', name: 'Q-Ada', since: 0, latest: 0 }]);
  expect(read.work.apps.map((a) => [a.app, a.name])).toEqual([['Torq', '']]);
  expect(read.work.total).toBe(3);
});
