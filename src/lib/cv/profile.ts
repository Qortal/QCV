/**
 * The words of a CV, written from what was read: the profile paragraph, the
 * experience timeline and the skills. Plain facts with figures and dates:
 * nothing is guessed, and nothing judges the account.
 */
import { daysSince, formatCount, formatMonth, plural } from '../format';
import { FAMILY_LABEL, type Family } from './families';
import { monthIndex, monthStart, type History } from './history';
import { isTestName, type Site, type Work } from './work';

export type Group = {
  id: number;
  name: string;
  members: number;
  /** The owner's primary name, which publishes the group's avatar; '' when it has none. */
  ownerName: string;
  /** The account owns it. */
  owner: boolean;
  admin: boolean;
};

export type Standing = {
  level: number;
  blocksMinted: number;
  minter: boolean;
  minterAdmin: boolean;
  joinedMinterAt: number | null;
};

export type CvFacts = {
  /** The primary name, or '' when it has none. */
  name: string;
  standing: Standing | null;
  /** The account's first transaction. */
  firstSeen: number | null;
  history: History | null;
  /** The transaction read stopped at its limit: totals are "at least". */
  capped: boolean;
  groups: readonly Group[] | null;
  work: Work | null;
};

/** "A", "A and B", "A, B and C". */
export function list(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The first `max` names, then how many more. */
function some(names: readonly string[], max: number): string {
  const more = names.length - max;
  return list(more > 0 ? [...names.slice(0, max), `${formatCount(more)} more`] : names);
}

/** "3 years and 2 months", "8 months", "12 days". */
function span(from: number, to: number): string {
  const a = new Date(from);
  const b = new Date(to);
  let months = monthIndex(to) - monthIndex(from);
  if (b.getUTCDate() < a.getUTCDate()) months -= 1;
  if (months < 2) return plural(Math.max(1, daysSince(from, to)), 'day');
  if (months < 12) return plural(months, 'month');
  const rest = months % 12;
  return rest ? `${plural(Math.floor(months / 12), 'year')} and ${plural(rest, 'month')}` : plural(months / 12, 'year');
}

/** Groups fit to name: a name left as a test isn't. */
function ownGroups(groups: readonly Group[]): Group[] {
  return groups.filter((g) => g.owner && !isTestName(g.name)).sort((a, b) => b.members - a.members);
}

/** The first sentence names the account; the next ones say "they" (or "it" for an account with no name). */
function subjects(name: string) {
  let first = true;
  return () => {
    const named = first;
    first = false;
    if (named) return { who: name || 'This account', have: 'has', are: 'is', run: 'runs' };
    return name
      ? { who: 'They', have: 'have', are: 'are', run: 'run' }
      : { who: 'It', have: 'has', are: 'is', run: 'runs' };
  };
}

function historySentence(f: CvFacts, next: ReturnType<typeof subjects>, now: number): string | null {
  const h = f.history;
  if (!f.firstSeen && !h?.made) return null;
  const s = next();
  const made = h?.made
    ? `made ${f.capped ? 'at least ' : ''}${plural(h.made, 'transaction')}${
        h.activeDays > 1 ? ` on ${f.capped ? 'at least ' : ''}${formatCount(h.activeDays)} different days` : ''
      }`
    : '';
  if (!f.firstSeen) return `${s.who} ${s.have} ${made}.`;
  const since = `been on Qortal since ${formatMonth(f.firstSeen)} (${span(f.firstSeen, now)})`;
  return made ? `${s.who} ${s.have} ${since} and ${s.have} ${made}.` : `${s.who} ${s.have} ${since}.`;
}

function workSentences(work: Work, next: ReturnType<typeof subjects>): string[] {
  const out: string[] = [];
  const apps = work.sites.filter((s) => s.kind === 'Q-App').map((s) => s.name);
  const webs = work.sites.filter((s) => s.kind === 'website').map((s) => s.name);
  const sites = [
    apps.length ? `the ${apps.length === 1 ? 'Q-App' : 'Q-Apps'} ${some(apps, 3)}` : '',
    webs.length ? `the ${webs.length === 1 ? 'website' : 'websites'} ${some(webs, 3)}` : '',
  ].filter(Boolean);
  if (sites.length) {
    const s = next();
    out.push(`${s.who} ${s.run} ${sites.join(', and ')}.`);
  }
  if (work.apps.length) {
    const s = next();
    const shown = work.apps.slice(0, 3).map((a) => `${plural(a.count, a.one, a.many)} on ${a.on}`);
    const rest = work.apps.slice(3).reduce((sum, a) => sum + a.count, 0);
    if (rest) shown.push(`${plural(rest, 'other piece')} of work`);
    out.push(`${s.who} ${s.have} published ${list(shown)}.`);
  }
  return out;
}

function groupsSentence(groups: readonly Group[], next: ReturnType<typeof subjects>): string | null {
  if (!groups.length) return null;
  const own = ownGroups(groups);
  const s = next();
  const base = `${s.who} ${s.are} in ${plural(groups.length, 'group')}`;
  if (!own.length) return `${base}.`;
  return `${base} and ${s.run} ${own.length <= 2 ? list(own.map((g) => g.name)) : `${formatCount(own.length)} of them, among them ${own[0]!.name}`}.`;
}

/** The profile: a few plain sentences, or '' when there is nothing to say yet. */
export function profileOf(f: CvFacts, now = Date.now()): string {
  const next = subjects(f.name);
  const out: (string | null)[] = [historySentence(f, next, now)];
  if (f.work) out.push(...workSentences(f.work, next));
  if (f.groups) out.push(groupsSentence(f.groups, next));
  if (f.standing && f.standing.blocksMinted > 0) {
    const s = next();
    out.push(
      `${s.who} ${s.have} minted ${plural(f.standing.blocksMinted, 'block')} and ${s.are} at level ${f.standing.level}.`,
    );
  }
  return out.filter(Boolean).join(' ');
}

/** What stands beside a step: a sign, or the avatar of an app, a website or a group. */
export type StepMark =
  | { icon: 'shield' | 'bolt' | 'badge' | 'flag' | 'upload' }
  | { avatar: string }
  | { group: Pick<Group, 'id' | 'name' | 'ownerName'> };

export type Step = {
  key: string;
  at: number;
  title: string;
  detail?: string;
  /** Shown with its date and time, not just the month. */
  exact?: boolean;
  tone: 'primary' | 'success' | 'default';
  mark: StepMark;
};

const NAME_WORDS = { registered: 'Registered', renamed: 'Took', bought: 'Bought' } as const;

/** The experience timeline, newest first. */
export function experienceOf(f: CvFacts): Step[] {
  const out: Step[] = [];
  const add = (step: Step) => {
    if (step.at > 0) out.push(step);
  };
  const h = f.history;
  if (f.standing?.minterAdmin && h?.minterAdminAt) {
    add({ key: 'admin', at: h.minterAdminAt, title: 'Became a Minter Admin', tone: 'primary', mark: { icon: 'shield' } });
  }
  if (f.standing?.joinedMinterAt) {
    add({ key: 'minter', at: f.standing.joinedMinterAt, title: 'Joined the MINTER group', tone: 'success', mark: { icon: 'bolt' } });
  }
  const first = h?.firstName;
  if (first) {
    add({
      key: 'first-name',
      at: first.at,
      title: `First name ${first.how === 'bought' ? 'bought' : 'registered'}: ${first.name}`,
      exact: true,
      tone: 'default',
      mark: { icon: 'badge' },
    });
  }
  if (h && f.name && f.name !== first?.name) {
    // The last time it got this name: it may have sold it and bought it back.
    const got = h.names.filter((n) => n.name === f.name).sort((a, b) => b.at - a.at)[0];
    if (got) {
      add({
        key: 'name',
        at: got.at,
        title: `${NAME_WORDS[got.how]} the name ${got.name}`,
        exact: true,
        tone: 'default',
        mark: { icon: 'badge' },
      });
    }
  }
  for (const site of [...(f.work?.sites ?? [])].sort((a, b) => a.since - b.since).slice(0, 4)) {
    add({
      key: `site-${site.kind}-${site.name}`,
      at: site.since,
      title: `Published ${siteWords(site)}`,
      tone: 'primary',
      mark: { avatar: site.name },
    });
  }
  const opened = [...(f.work?.apps ?? [])].filter((a) => a.since > 0).sort((a, b) => a.since - b.since)[0];
  if (opened) {
    add({
      key: 'work',
      at: opened.since,
      title: `First ${opened.one} published`,
      detail: `On ${opened.on}`,
      tone: 'default',
      mark: opened.logo ? { avatar: opened.logo } : { icon: 'upload' },
    });
  }
  for (const g of ownGroups(f.groups ?? []).slice(0, 2)) {
    const started = h?.groupsStarted.find((x) => x.name === g.name);
    if (started) {
      add({
        key: `group-${g.id}`,
        at: started.at,
        title: `Started the group ${g.name}`,
        detail: plural(g.members, 'member'),
        tone: 'default',
        mark: { group: g },
      });
    }
  }
  if (f.firstSeen) {
    add({ key: 'first', at: f.firstSeen, title: 'First seen on Qortal', exact: true, tone: 'default', mark: { icon: 'flag' } });
  }
  return out.sort((a, b) => b.at - a.at);
}

function siteWords(site: Site): string {
  return site.kind === 'Q-App' ? `the Q-App ${site.name}` : `the website ${site.name}`;
}

export type Skill = { family: Family; label: string; count: number; share: number };

/** What the account does most, as shares of the transactions it made. */
export function skillsOf(h: History): Skill[] {
  return (Object.entries(h.families) as [Family, number][])
    .filter(([family, count]) => family !== 'other' && count > 0)
    .map(([family, count]) => ({ family, label: FAMILY_LABEL[family], count, share: count / h.made }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}

export type Period = { start: number; end: number; count: number };

/** The account's activity in equal periods: months, or quarters or years when there are too many. */
export function periodsOf(h: History, now = Date.now()): { unit: 'month' | 'quarter' | 'year'; periods: Period[] } {
  const last = monthIndex(now);
  const first = h.months.size ? Math.min(...h.months.keys()) : last;
  const months = last - first + 1;
  const [unit, size] = months <= 30 ? (['month', 1] as const) : months <= 120 ? (['quarter', 3] as const) : (['year', 12] as const);
  const periods: Period[] = [];
  for (let at = first - (first % size); at <= last; at += size) {
    let count = 0;
    for (let m = at; m < at + size; m++) count += h.months.get(m) ?? 0;
    periods.push({ start: monthStart(at), end: monthStart(at + size), count });
  }
  return { unit, periods };
}
