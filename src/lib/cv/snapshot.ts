/**
 * A CV's saved copy: what takes a long read (its transactions and its work on
 * QDN), kept in the account's own pin so its CV opens at once. Its level,
 * blocks minted, minting and groups are never in it: they are quick to read,
 * and its owner writes this copy.
 */
import { isAddress } from '../node';
import { FAMILY_LABEL, type Family } from './families';
import { sideOf, type History, type NameEvent, type Peer, type Side } from './history';
import { kindNamed, type AppWork, type Site, type Work } from './work';

export type Snapshot = {
  /** When it was read. */
  at: number;
  firstSeen: number | null;
  capped: boolean;
  history: History;
  work: Work;
};

/** As published. Never change what a field means; new ones may be added. */
export type SavedCopy = {
  at: number;
  made: number;
  days: number;
  first: number | null;
  last: number | null;
  /** Only the newest transactions were read. */
  capped?: true;
  families: Record<string, number>;
  /** [month since year 0, transactions]. */
  months: [number, number][];
  /** [address, payments received, payments sent, payments]. */
  peers: [string, number, number, number][];
  /** Accounts on each side: [received only, sent only, both]. */
  peerTotals: [number, number, number];
  name?: { name: string; at: number; how: NameEvent['how'] };
  /** [group, when it was started]. */
  started: [string, number][];
  adminAt?: number;
  /** ['app' or 'website', name, since]. */
  sites: ['app' | 'website', string, number][];
  /** [app, pieces, since, latest, the name that published the most of them]. */
  apps: [string, number, number, number, string][];
  works: number;
};

const PEERS_A_SIDE = 12;
const STARTED_MAX = 20;
export const SITES_MAX = 60;

const SIDES: readonly Side[] = ['in', 'out', 'both'];

/** What is published. `groups`: the groups it owns now (only those are dated on a CV); null to keep them all. */
export function packSnapshot(s: Snapshot, name: string, groups: readonly string[] | null, sites = SITES_MAX): SavedCopy {
  const h = s.history;
  const got = h.names.filter((n) => n.name === name).sort((a, b) => b.at - a.at)[0];
  return {
    at: s.at,
    made: h.made,
    days: h.activeDays,
    first: s.firstSeen,
    last: h.lastActive,
    ...(s.capped ? { capped: true as const } : {}),
    families: h.families,
    months: [...h.months].sort((a, b) => a[0] - b[0]),
    peers: SIDES.flatMap((side) => h.peers.filter((p) => sideOf(p) === side).slice(0, PEERS_A_SIDE)).map(
      (p): SavedCopy['peers'][number] => [p.address, p.received, p.sent, p.count],
    ),
    peerTotals: [h.peerTotals.in, h.peerTotals.out, h.peerTotals.both],
    ...(got ? { name: got } : {}),
    started: h.groupsStarted
      .filter((g) => !groups || groups.includes(g.name))
      .slice(0, STARTED_MAX)
      .map((g): [string, number] => [g.name, g.at]),
    ...(h.minterAdminAt ? { adminAt: h.minterAdminAt } : {}),
    sites: s.work.sites.slice(0, sites).map((x): SavedCopy['sites'][number] => [x.kind === 'Q-App' ? 'app' : 'website', x.name, x.since]),
    apps: s.work.apps.map((a): SavedCopy['apps'][number] => [
      a.app,
      a.count,
      a.since,
      a.latest,
      a.name,
    ]),
    works: s.work.total,
  };
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const text = (v: unknown, max = 80): string =>
  typeof v === 'string'
    ? v
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, max)
    : '';
const rows = (v: unknown, max: number): unknown[][] =>
  Array.isArray(v) ? v.slice(0, max).filter((r): r is unknown[] => Array.isArray(r)) : [];

/** Reads a saved copy; null when there is none or it isn't one. Anyone can publish anything: nothing in it is taken as it is. */
export function parseSnapshot(body: unknown): Snapshot | null {
  const s = body as Partial<Record<keyof SavedCopy, unknown>> | null;
  if (!s || typeof s !== 'object' || !num(s.at)) return null;

  const families: Partial<Record<Family, number>> = {};
  for (const [family, count] of Object.entries((s.families as object | undefined) ?? {})) {
    if (Object.hasOwn(FAMILY_LABEL, family) && num(count)) families[family as Family] = num(count);
  }
  const months = new Map<number, number>();
  for (const [month, count] of rows(s.months, 1_200)) {
    // From 2009 to 2199: a wild month would stretch the chart for ever.
    if (Number.isInteger(month) && num(month) > 24_100 && num(month) < 26_400 && num(count)) months.set(num(month), num(count));
  }
  const peers = rows(s.peers, 100)
    .map(([address, received, sent, count]): Peer => {
      const ways = { received: num(received), sent: num(sent) };
      return { address: text(address), ...ways, count: Math.max(num(count), ways.received, ways.sent) };
    })
    .filter((p) => isAddress(p.address) && (p.received || p.sent))
    .sort((a, b) => b.count - a.count || a.address.localeCompare(b.address));
  const totals = Array.isArray(s.peerTotals) ? s.peerTotals : [];
  const peerTotals = Object.fromEntries(
    SIDES.map((side, i) => [side, Math.max(num(totals[i]), peers.filter((p) => sideOf(p) === side).length)]),
  ) as Record<Side, number>;

  const named = s.name as Partial<NameEvent> | undefined;
  const how = named?.how === 'bought' || named?.how === 'renamed' ? named.how : 'registered';
  const sites = rows(s.sites, 200)
    .map(([kind, name, since]): Site => ({ kind: kind === 'app' ? 'Q-App' : 'website', name: text(name), since: num(since) }))
    .filter((x) => x.name);
  const apps = rows(s.apps, 50).flatMap(([app, count, since, latest, name]): AppWork[] => {
    const k = kindNamed(text(app));
    if (!k || !num(count)) return [];
    const { one, many, on, logo } = k;
    return [{ app: k.app, on, logo, one, many, count: num(count), since: num(since), latest: num(latest), name: text(name) }];
  });
  return {
    at: num(s.at),
    firstSeen: num(s.first) || null,
    capped: s.capped === true,
    history: {
      made: num(s.made),
      families,
      months,
      activeDays: num(s.days),
      lastActive: num(s.last) || null,
      oldest: num(s.first) || null,
      peers,
      peerTotals,
      names: named && text(named.name) && num(named.at) ? [{ name: text(named.name), at: num(named.at), how }] : [],
      groupsStarted: rows(s.started, 50)
        .map(([name, at]) => ({ name: text(name), at: num(at) }))
        .filter((g) => g.name && g.at),
      minterAdminAt: num(s.adminAt) || null,
    },
    work: { sites, apps, total: num(s.works) || sites.length + apps.reduce((sum, a) => sum + a.count, 0) },
  };
}
