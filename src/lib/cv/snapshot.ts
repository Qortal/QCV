/**
 * A CV's saved copy: what takes a long read (its transactions and its work on
 * QDN), kept in the account's own pin so its CV opens at once. Its level,
 * blocks minted, minting, groups, names and holdings are never in it: they are
 * quick to read, and its owner writes this copy. Nor is its QORT minted: not
 * everyone sees that on a CV, and anyone can read this.
 */
import { isAddress } from '../node';
import { assetKey, groupKey, nameKey, siteKey } from './experience';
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
  /** The primary name, and the first it ever got. */
  name?: NameEvent;
  firstName?: NameEvent;
  /** The other names it owns: [name, when it got it, how]. */
  names?: [string, number, NameEvent['how']][];
  /** The names it publishes under: [name, publishes], the most first. */
  byName?: [string, number][];
  /** [group, when it was started]. */
  started: [string, number][];
  /** The Q-Assets it created: [id, name, when]. */
  assets?: [number, string, number][];
  adminAt?: number;
  /** ['app' or 'website', name, since, latest]. */
  sites: ['app' | 'website', string, number, number][];
  /** [app, pieces, since, latest, the name that published the most of them]. */
  apps: [string, number, number, number, string][];
  works: number;
};

const PEERS_A_SIDE = 12;
const STARTED_MAX = 40;
const ASSETS_MAX = 30;
export const SITES_MAX = 60;
const NAMES_MAX = 150;

const SIDES: readonly Side[] = ['in', 'out', 'both'];

/** The groups and names an account owns now: only those are dated on a CV. Null for what wasn't read. */
export type Owns = { groups: readonly { id: number; name: string }[] | null; names: readonly string[] | null };

/** The first `max` of them, and any the owner chose for the experience. */
function some<T>(items: readonly T[], max: number, chosen: ReadonlySet<string>, keyOf: (item: T) => string): T[] {
  let room = max - items.filter((x) => chosen.has(keyOf(x))).length;
  return items.filter((x) => chosen.has(keyOf(x)) || room-- > 0);
}

/**
 * What is published. `sites` is the most Q-Apps and websites in it; with none, only the names a CV starts with.
 * What the owner chose for the experience (`chosen`: their keys) is always in it.
 */
export function packSnapshot(
  s: Snapshot,
  name: string,
  owns: Owns,
  sites = SITES_MAX,
  chosen: ReadonlySet<string> = new Set(),
): SavedCopy {
  const h = s.history;
  const got = new Map([...h.names].sort((a, b) => a.at - b.at).map((n) => [n.name, n]));
  const primary = got.get(name);
  const others = some(
    [...got.values()].filter((n) => n !== primary && owns.names?.includes(n.name)),
    sites ? NAMES_MAX : 0,
    chosen,
    (n) => nameKey(n.name),
  );
  // The biggest groups first, as they come.
  const started = owns.groups
    ? owns.groups.flatMap(({ id, name: group }) => {
        const g = h.groupsStarted.find((x) => x.name === group);
        return g ? [{ ...g, key: groupKey(id) }] : [];
      })
    : h.groupsStarted.map((g) => ({ ...g, key: '' }));
  const kept = new Set(some([...s.work.sites].sort((a, b) => b.latest - a.latest), sites, chosen, siteKey));
  const byName = sites
    ? [...s.work.byName]
        .filter(([n]) => !owns.names || owns.names.includes(n))
        .sort((a, b) => b[1] - a[1])
        .slice(0, NAMES_MAX)
    : [];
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
    ...(primary ? { name: primary } : {}),
    ...(h.firstName ? { firstName: h.firstName } : {}),
    ...(others.length ? { names: others.map((n): [string, number, NameEvent['how']] => [n.name, n.at, n.how]) } : {}),
    ...(byName.length ? { byName } : {}),
    started: some(started, STARTED_MAX, chosen, (g) => g.key).map((g): [string, number] => [g.name, g.at]),
    ...(h.assetsIssued.length
      ? { assets: some(h.assetsIssued, ASSETS_MAX, chosen, (a) => assetKey(a.id)).map((a): [number, string, number] => [a.id, a.name, a.at]) }
      : {}),
    ...(h.minterAdminAt ? { adminAt: h.minterAdminAt } : {}),
    sites: s.work.sites
      .filter((x) => kept.has(x))
      .map((x): SavedCopy['sites'][number] => [x.kind === 'Q-App' ? 'app' : 'website', x.name, x.since, x.latest]),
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

function readName(body: unknown): NameEvent[] {
  const n = body as Partial<Record<keyof NameEvent, unknown>> | null | undefined;
  const name = text(n?.name);
  if (!name || !num(n?.at)) return [];
  return [{ name, at: num(n?.at), how: n?.how === 'bought' || n?.how === 'renamed' ? n.how : 'registered' }];
}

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

  const sites = rows(s.sites, 200)
    .map(([kind, name, since, latest]): Site => ({
      kind: kind === 'app' ? 'Q-App' : 'website',
      name: text(name),
      since: num(since),
      latest: Math.max(num(since), num(latest)),
    }))
    .filter((x) => x.name);
  const byName = new Map(
    rows(s.byName, 500).flatMap(([name, count]): [string, number][] => (text(name) && num(count) ? [[text(name), num(count)]] : [])),
  );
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
      names: [...readName(s.name), ...rows(s.names, 500).flatMap(([name, at, how]) => readName({ name, at, how }))],
      firstName: readName(s.firstName)[0] ?? null,
      groupsStarted: rows(s.started, 50)
        .map(([name, at]) => ({ name: text(name), at: num(at) }))
        .filter((g) => g.name && g.at),
      assetsIssued: rows(s.assets, 100)
        .map(([id, name, at]) => ({ id: num(id), name: text(name), at: num(at) }))
        .filter((a) => Number.isInteger(a.id) && a.id > 0 && a.name && a.at),
      minterAdminAt: num(s.adminAt) || null,
    },
    work: { sites, apps, byName, total: num(s.works) || sites.length + apps.reduce((sum, a) => sum + a.count, 0) },
  };
}
