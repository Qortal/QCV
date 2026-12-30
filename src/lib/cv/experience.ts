/**
 * The experience timeline: everything dated that an account did, which of it a
 * CV shows by itself, and what its owner chose to show instead. Titles and
 * dates always come from what was read; an owner only chooses, and may add a
 * line of their own.
 */
import { plural } from '../format';
import type { ImageRef } from '../images';
import type { Holdings } from './holdings';
import { ownedNames } from './owned';
import { ownGroups, type CvFacts, type Group } from './profile';
import type { Site } from './work';

/** What stands beside a step: a sign, a coin, or the avatar of an app, a website or a group. */
export type StepMark =
  | { icon: 'rocket' | 'nameBadge' | 'tag' | 'bolt' | 'verified' | 'cloud' }
  | { avatar: string }
  | { group: Pick<Group, 'id' | 'name' | 'ownerName'> }
  | { coin: ImageRef; name: string };

export type StepKind = 'milestone' | 'site' | 'group' | 'asset' | 'made' | 'name';

export type Step = {
  key: string;
  kind: StepKind;
  at: number;
  title: string;
  detail?: string;
  /** The owner's own words about it. */
  note?: string;
  /** Shown with its date and time, not just the month. */
  exact?: boolean;
  /** For a name: how much is published under it. */
  works?: number;
  mark: StepMark;
};

/** Never change these: owners' choices are published by them. */
export const siteKey = (s: Pick<Site, 'kind' | 'name'>) => `${s.kind === 'Q-App' ? 'app' : 'web'}:${s.name}`;
export const groupKey = (id: number) => `group:${id}`;
export const assetKey = (id: number) => `asset:${id}`;
export const nameKey = (name: string) => `name:${name}`;
const madeKey = (app: string) => `made:${app}`;

/** Something its owner chose to show, and what they wrote about it ('' for nothing). */
export type Choice = { key: string; note: string };

export const CHOICES_MAX = 15;
export const NOTE_MAX = 100;
const KEY_MAX = 120;

/** One line, without control characters. */
export function cleanNote(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, NOTE_MAX)
  );
}

/** Reads an owner's choices; null when there are none, and the timeline is up to QCV. */
export function cleanChoices(body: unknown): Choice[] | null {
  const out = new Map<string, Choice>();
  for (const row of Array.isArray(body) ? body.slice(0, 100) : []) {
    const { key, note } = (row ?? {}) as { key?: unknown; note?: unknown };
    if (typeof key !== 'string' || !key || key.length > KEY_MAX || out.has(key) || out.size >= CHOICES_MAX) continue;
    out.set(key, { key, note: typeof note === 'string' ? cleanNote(note) : '' });
  }
  return out.size ? [...out.values()] : null;
}

export type ExperienceFacts = CvFacts & {
  /** The names it owns now; null when that wasn't read. */
  owned: readonly string[] | null;
  /** For its coins' pictures. */
  holdings: Pick<Holdings, 'assets'> | null;
};

const NAME_WORDS = { registered: 'Registered', renamed: 'Took', bought: 'Bought' } as const;

/** Everything there is to show, the newest first. */
export function everyStep(f: ExperienceFacts): Step[] {
  const out: Step[] = [];
  const add = (step: Step) => {
    if (step.at > 0) out.push(step);
  };
  const h = f.history;
  if (f.standing?.minterAdmin && h?.minterAdminAt) {
    add({ key: 'admin', kind: 'milestone', at: h.minterAdminAt, title: 'Became a Minter Admin', mark: { icon: 'verified' } });
  }
  if (f.standing?.joinedMinterAt) {
    add({
      key: 'minter',
      kind: 'milestone',
      at: f.standing.joinedMinterAt,
      title: 'Joined the MINTER group',
      mark: { icon: 'bolt' },
    });
  }
  const first = h?.firstName;
  if (first) {
    add({
      key: 'first-name',
      kind: 'milestone',
      at: first.at,
      title: `First name ${first.how === 'bought' ? 'bought' : 'registered'}: ${first.name}`,
      exact: true,
      mark: { icon: 'nameBadge' },
    });
  }
  for (const n of ownedNames(f.owned ?? (f.name ? [f.name] : []), h?.names ?? [], f.name, f.work?.byName)) {
    if (!n.at || !n.how || n.name === first?.name) continue;
    add({
      key: nameKey(n.name),
      kind: 'name',
      at: n.at,
      title: `${NAME_WORDS[n.how]} the name ${n.name}`,
      exact: true,
      works: n.works,
      mark: { icon: 'tag' },
    });
  }
  for (const site of f.work?.sites ?? []) {
    add({
      key: siteKey(site),
      kind: 'site',
      at: site.since,
      title: `Published the ${site.kind} ${site.name}`,
      mark: { avatar: site.name },
    });
  }
  for (const a of f.work?.apps ?? []) {
    add({
      key: madeKey(a.app),
      kind: 'made',
      at: a.since,
      title: `First ${a.one} on ${a.on}`,
      mark: a.logo ? { avatar: a.logo } : { icon: 'cloud' },
    });
  }
  for (const g of ownGroups(f.groups ?? [])) {
    const started = h?.groupsStarted.find((x) => x.name === g.name);
    if (!started) continue;
    add({
      key: groupKey(g.id),
      kind: 'group',
      at: started.at,
      title: `Started the group ${g.name}`,
      detail: plural(g.members, 'member'),
      mark: { group: g },
    });
  }
  for (const a of h?.assetsIssued ?? []) {
    add({
      key: assetKey(a.id),
      kind: 'asset',
      at: a.at,
      title: `Created the Q-Asset ${a.name}`,
      mark: { coin: f.holdings?.assets.find((x) => x.id === a.id)?.image ?? '', name: a.name },
    });
  }
  if (f.firstSeen) {
    add({ key: 'first', kind: 'milestone', at: f.firstSeen, title: 'First seen on Qortal', exact: true, mark: { icon: 'rocket' } });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** The newest sites a CV shows by itself, besides the very first one. */
const NEWEST_SITES = 3;
const BIGGEST_GROUPS = 2;
/** An account with no more steps than this shows them all: it is the most the choice below comes to. */
const FEW = 12;

/**
 * What a CV shows by itself: the milestones, the first site and the newest, the biggest groups, and the first piece of
 * work. All there is when that is little (but the other names, which have a list of their own).
 */
export function automatic(f: ExperienceFacts, steps: readonly Step[]): ReadonlySet<string> {
  const little = steps.filter((s) => s.kind !== 'name' || s.key === nameKey(f.name));
  if (little.length <= FEW) return new Set(little.map((s) => s.key));
  const of = (kind: StepKind) => steps.filter((s) => s.kind === kind);
  const sites = of('site');
  const groups = new Set(of('group').map((s) => s.key));
  return new Set([
    ...of('milestone').map((s) => s.key),
    nameKey(f.name),
    ...[...sites.slice(0, NEWEST_SITES), ...sites.slice(-1)].map((s) => s.key),
    ...ownGroups(f.groups ?? [])
      .map((g) => groupKey(g.id))
      .filter((key) => groups.has(key))
      .slice(0, BIGGEST_GROUPS),
    ...of('made')
      .slice(-1)
      .map((s) => s.key),
  ]);
}

/**
 * The timeline, newest first: what the owner chose, or what QCV does. `all`
 * has everything else in it too, for a reader who asks for more (but the
 * names, which have a list of their own).
 */
export function experienceOf(f: ExperienceFacts, chosen: readonly Choice[] | null): { steps: Step[]; all: Step[] } {
  const every = everyStep(f);
  const auto = automatic(f, every);
  const notes = new Map(chosen?.map((c) => [c.key, c.note]));
  // What it chose may be gone since: a name sold, a group handed over.
  const on = every.some((s) => notes.has(s.key)) ? notes : auto;
  const all = every
    .filter((s) => s.kind !== 'name' || on.has(s.key) || auto.has(s.key))
    .map((s) => (notes.get(s.key) ? { ...s, note: notes.get(s.key) } : s));
  return { steps: all.filter((s) => on.has(s.key)), all };
}

/**
 * The steps by year, as the timeline has them: a year starts on the left and
 * takes turns; one with a single step takes the other side from the last.
 */
export function byYear(steps: readonly Step[]): { year: number; items: { step: Step; i: number; left: boolean }[] }[] {
  const years = new Map<number, { step: Step; i: number }[]>();
  steps.forEach((step, i) => {
    const year = new Date(step.at).getFullYear();
    years.set(year, [...(years.get(year) ?? []), { step, i }]);
  });
  let left = false;
  return [...years].map(([year, items]) => ({
    year,
    items: items.map((item, k) => {
      left = items.length > 1 ? k % 2 === 0 : !left;
      return { ...item, left };
    }),
  }));
}
