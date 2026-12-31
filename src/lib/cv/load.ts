/** Reads an account's CV from the node, part by part, and says so as each part arrives. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getJson, getList } from '../node';
import { MINTER_GROUP, minters } from '../minters';
import { namesOwnedBy, primaryName } from '../names';
import { firstOf, HistoryCounter, nameEventOf, type History, type Peers, type RawTx } from './history';
import { readHoldings, type Holdings } from './holdings';
import { itemsOf, kindNamed, workOf, type Item, type Resource } from './work';
import type { CvFacts, Group } from './profile';
import type { Snapshot } from './snapshot';

export type PartState = 'reading' | 'done' | 'failed';

export type Cv = CvFacts & {
  address: string;
  /** The primary name has been read. */
  named: boolean;
  /** The names it owns now. */
  owned: string[] | null;
  /** What it holds now. */
  holdings: Holdings | null;
  /** Every transaction counted, for its QORT minted; null until they are read. */
  counter: HistoryCounter | null;
  parts: Record<'account' | 'history' | 'groups' | 'work' | 'holdings' | 'names', PartState>;
  /** Counted so far, for the progress line. */
  readTx: number;
  readQdn: number;
  /** When its transactions and work had been read; 0 until then. */
  readAt: number;
};

const TX_PAGE = 5_000;
/** The most transactions read for one CV: the newest ones. QORT minted needs them all. */
const TX_MAX = 60_000;
const QDN_PAGE = 5_000;
const QDN_MAX = 20_000;
/** The node takes as long for one name as for hundreds: as many go in one search as its address can hold. */
const NAMES_LENGTH = 6_000;

const KEEP_MS = 5 * 60_000;
const KEEP_MAX = 20;
const finished = new Map<string, Cv>();

function start(address: string): Cv {
  return {
    address,
    name: '',
    named: false,
    parts: {
      account: 'reading',
      history: 'reading',
      groups: 'reading',
      work: 'reading',
      holdings: 'reading',
      names: 'reading',
    },
    holdings: null,
    counter: null,
    owned: null,
    standing: null,
    firstSeen: null,
    history: null,
    capped: false,
    groups: null,
    work: null,
    readTx: 0,
    readQdn: 0,
    readAt: 0,
  };
}

/** The CV read less than five minutes ago, if any. */
function recent(address: string): Cv | null {
  const kept = finished.get(address);
  return kept && Date.now() - kept.readAt < KEEP_MS ? kept : null;
}

function keep(cv: Cv): void {
  finished.delete(cv.address);
  finished.set(cv.address, cv);
  if (finished.size > KEEP_MAX) finished.delete(finished.keys().next().value!);
}

type RawGroup = { groupId?: number; groupName?: string; memberCount?: number; owner?: string; ownerPrimaryName?: string; isAdmin?: boolean };

async function readGroups(address: string, signal: AbortSignal) {
  const rows = await getList<RawGroup>(`/groups/member/${address}`, signal);
  const groups: Group[] = rows
    .filter((g) => g.groupId && g.groupName)
    .map((g) => ({
      id: g.groupId!,
      name: g.groupName!.trim(),
      members: g.memberCount ?? 0,
      ownerName: g.ownerPrimaryName?.trim() ?? '',
      owner: g.owner === address,
      admin: Boolean(g.isAdmin),
    }))
    .sort((a, b) => Number(b.owner) - Number(a.owner) || Number(b.admin) - Number(a.admin) || b.members - a.members);
  const minter = groups.find((g) => g.id === MINTER_GROUP);
  return {
    groups,
    minter: Boolean(minter),
    minterAdmin: Boolean(minter?.admin),
    joinedMinterAt: minter ? ((await minters()).get(address) || null) : null,
  };
}

/** The families' payments, but those the chain has never had. */
const PAYMENTS = 'txType=PAYMENT&txType=MULTI_PAYMENT&txType=TRANSFER_ASSET';

/** Everyone an account ever traded payments with. Quick: only its payments are read, all of them. */
export async function readPeers(address: string, signal: AbortSignal): Promise<Peers> {
  const counter = new HistoryCounter(address);
  for (let offset = 0; ; offset += TX_PAGE) {
    const page = await getList<RawTx>(
      `/transactions/search?${PAYMENTS}&address=${address}&confirmationStatus=CONFIRMED&limit=${TX_PAGE}&offset=${offset}&reverse=true`,
      signal,
    );
    counter.add(page);
    if (page.length < TX_PAGE) break;
  }
  const { peers, peerTotals } = counter.result();
  return { peers, peerTotals };
}

async function readHistory(address: string, signal: AbortSignal, onPage: (read: number) => void) {
  const counter = new HistoryCounter(address);
  let capped = false;
  for (let offset = 0; ; offset += TX_PAGE) {
    if (offset >= TX_MAX) {
      capped = true;
      break;
    }
    const page = await getList<RawTx>(
      `/transactions/search?address=${address}&confirmationStatus=CONFIRMED&limit=${TX_PAGE}&offset=${offset}&reverse=true`,
      signal,
    );
    counter.add(page);
    onPage(counter.read);
    if (page.length < TX_PAGE) break;
  }
  const history = counter.result();
  let firstSeen = history.oldest;
  if (capped) {
    // Older than what was read: ask for the very first one.
    const first = await getList<RawTx>(`/transactions/address/${address}?limit=1&reverse=false`, signal);
    firstSeen = first[0]?.timestamp || firstSeen;
    // Its names too. This takes long: with all of its transactions read they are among those.
    const named = await getList<RawTx>(
      `/transactions/search?txType=REGISTER_NAME&txType=UPDATE_NAME&txType=BUY_NAME&address=${address}&confirmationStatus=CONFIRMED&limit=0`,
      signal,
    );
    history.names = named.flatMap((tx) => nameEventOf(tx, address) ?? []);
    history.firstName = firstOf(history.names);
    Object.assign(history, await readPeers(address, signal));
  }
  return { counter, read: { history, capped, firstSeen } };
}

/** `name=a&name=b…`, split where one would get too long. */
export function nameQueries(names: readonly string[], most = NAMES_LENGTH): string[] {
  const out: string[] = [];
  for (const name of names) {
    const next = `name=${encodeURIComponent(name)}`;
    const last = out.at(-1);
    if (last !== undefined && last.length + next.length < most) out[out.length - 1] = `${last}&${next}`;
    else out.push(next);
  }
  return out;
}

async function readResources(address: string, signal: AbortSignal, onPage: (read: number) => void): Promise<Resource[]> {
  const names = await namesOwnedBy(address, signal);
  const out: Resource[] = [];
  for (const who of nameQueries(names)) {
    for (let offset = 0; out.length < QDN_MAX; offset += QDN_PAGE) {
      const page = await getList<Resource>(
        `/arbitrary/resources/search?${who}&exactmatchnames=true&mode=ALL&limit=${QDN_PAGE}&offset=${offset}&reverse=true`,
        signal,
      );
      out.push(...page);
      onPage(out.length);
      if (page.length < QDN_PAGE) break;
    }
  }
  return out;
}

/**
 * The account's own work: a name it bought may come with the last owner's
 * publishes, which aren't its own.
 */
export function ownResources(resources: readonly Resource[], history: History): Resource[] {
  const boughtAt = new Map<string, number>();
  for (const n of history.names) {
    if (n.how === 'bought') boughtAt.set(n.name, Math.min(boughtAt.get(n.name) ?? n.at, n.at));
  }
  for (const n of history.names) if (n.how !== 'bought') boughtAt.delete(n.name);
  return resources.filter((r) => (r.created ?? r.updated ?? 0) >= (boughtAt.get(r.name ?? '') ?? 0));
}

/** The most a list of one app's pieces shows. */
export const ITEMS_MAX = 200;

/** What the account made with one app, the newest first: its own list, for an app with no page for a person. */
export async function readItems(address: string, app: string, history: History, signal: AbortSignal): Promise<Item[]> {
  const find = kindNamed(app)?.find;
  if (!find) return [];
  const [service, prefix] = find;
  const which = `service=${service}${prefix ? `&identifier=${encodeURIComponent(prefix)}&prefix=true` : ''}`;
  const found: Resource[] = [];
  for (const who of nameQueries(await namesOwnedBy(address, signal))) {
    found.push(
      ...(await getList<Resource>(
        `/arbitrary/resources/search?${which}&${who}&exactmatchnames=true&includemetadata=true&mode=ALL&limit=${ITEMS_MAX}&reverse=true`,
        signal,
      )),
    );
  }
  return itemsOf(ownResources(found, history), app).slice(0, ITEMS_MAX);
}

type Change = (change: Partial<Cv>, parts?: Partial<Cv['parts']>) => void;

/** The quick part: names, level, blocks minted, groups and what it holds. Never rejects: a part that failed says so. */
async function readAccount(address: string, signal: AbortSignal, set: Change): Promise<void> {
  const naming = primaryName(address)
    .then((name) => set({ name, named: true }))
    .catch(() => set({ named: true }));
  const account = getJson<{ level?: number; blocksMinted?: number }>(`/addresses/${address}`, signal);
  const groups = readGroups(address, signal);
  const standing = Promise.all([account, groups])
    .then(([a, g]) =>
      set(
        {
          standing: {
            level: a.level ?? 0,
            blocksMinted: a.blocksMinted ?? 0,
            minter: g.minter,
            minterAdmin: g.minterAdmin,
            joinedMinterAt: g.joinedMinterAt,
          },
        },
        { account: 'done' },
      ),
    )
    .catch(() => set({}, { account: 'failed' }));
  const grouped = groups.then((g) => set({ groups: g.groups }, { groups: 'done' })).catch(() => set({}, { groups: 'failed' }));
  const owned = namesOwnedBy(address, signal)
    .then((names) => set({ owned: names }, { names: 'done' }))
    .catch(() => set({}, { names: 'failed' }));
  const held = readHoldings(address, signal)
    .then((holdings) => set({ holdings }, { holdings: 'done' }))
    .catch(() => set({}, { holdings: 'failed' }));
  await Promise.all([naming, standing, grouped, owned, held]);
}

/** The long part: every transaction and everything published. Never rejects either. */
async function readRecord(address: string, signal: AbortSignal, set: Change): Promise<void> {
  const reading = readHistory(address, signal, (readTx) => set({ readTx }));
  const historied = reading
    .then(({ counter, read }) => set({ ...read, counter }, { history: 'done' }))
    .catch(() => set({}, { history: 'failed' }));
  const worked = Promise.all([readResources(address, signal, (readQdn) => set({ readQdn })), reading])
    .then(([resources, { read }]) => set({ work: workOf(ownResources(resources, read.history)) }, { work: 'done' }))
    .catch(() => set({}, { work: 'failed' }));
  await Promise.all([historied, worked]);
}

const settled = (cv: Cv) => cv.parts.history !== 'reading' && cv.parts.work !== 'reading';
const complete = (cv: Cv) => settled(cv) && cv.parts.history === 'done' && cv.parts.work === 'done';

/** What to save of a CV read from the node, or null when it isn't all there. */
export function snapshotOf(cv: Cv): Snapshot | null {
  if (!complete(cv) || !cv.history || !cv.work) return null;
  return {
    at: cv.readAt || Date.now(),
    firstSeen: cv.firstSeen,
    capped: cv.capped,
    history: cv.history,
    work: cv.work,
  };
}

export type CvRead = {
  cv: Cv;
  /** Some of it is still on its way, and nothing stands in for it. */
  loading: boolean;
  failed: boolean;
  /** When the saved copy on show was read; null when the CV was read just now. */
  savedAt: number | null;
  /** The saved copy is on show while everything is read again. */
  refreshing: boolean;
  retry: () => void;
  /** Reads everything again, in place of the saved copy. */
  readNow: () => void;
  /** The CV as read from the node, once it is complete. */
  fresh: Cv | null;
  /** How far the reading is, behind a saved copy too. */
  progress: Pick<Cv, 'parts' | 'readTx' | 'readQdn'>;
};

/**
 * The account's CV, read as the component shows it (one component per account:
 * key it by address). `saved` is the copy in its pinned CV, 'reading' until
 * that is known: with one, the long part isn't read at all unless asked for.
 */
export function useCv(address: string, saved: Snapshot | null | 'reading'): CvRead {
  const [kept] = useState(() => recent(address));
  const [cv, setCv] = useState<Cv>(() => kept ?? start(address));
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState(false);
  const known = saved !== 'reading';
  const copy = kept || !known ? null : saved;
  const cached = Boolean(kept) && attempt === 0 && !live;
  const wantsRecord = !cached && known && (!copy || live);

  const setter = useCallback((signal: AbortSignal): Change => {
    return (change, parts = {}) => {
      if (!signal.aborted) setCv((now) => ({ ...now, ...change, parts: { ...now.parts, ...parts } }));
    };
  }, []);

  useEffect(() => {
    if (cached) return;
    const ctl = new AbortController();
    void readAccount(address, ctl.signal, setter(ctl.signal));
    return () => ctl.abort();
  }, [address, attempt, cached, setter]);

  useEffect(() => {
    if (!wantsRecord) return;
    const ctl = new AbortController();
    const set = setter(ctl.signal);
    void readRecord(address, ctl.signal, set).then(() => set({ readAt: Date.now() }));
    return () => ctl.abort();
  }, [address, attempt, wantsRecord, setter]);

  useEffect(() => {
    if (cv.readAt && cv.named && Object.values(cv.parts).every((p) => p === 'done')) keep(cv);
  }, [cv]);

  const retry = useCallback(() => {
    setCv(start(address));
    setAttempt((n) => n + 1);
  }, [address]);
  const readNow = useCallback(() => {
    setCv((now) => ({
      ...now,
      history: null,
      work: null,
      counter: null,
      readTx: 0,
      readQdn: 0,
      readAt: 0,
      parts: { ...now.parts, history: 'reading', work: 'reading' },
    }));
    setLive(true);
    setAttempt((n) => n + 1);
  }, []);

  const stand = copy && !complete(cv) ? copy : null;
  const shown = useMemo<Cv>(
    () =>
      stand
        ? {
            ...cv,
            history: stand.history,
            work: stand.work,
            capped: stand.capped,
            firstSeen: stand.firstSeen,
            parts: { ...cv.parts, history: 'done', work: 'done' },
          }
        : cv,
    [cv, stand],
  );
  const states = Object.values(shown.parts);
  const loading = !shown.named || states.includes('reading');
  const refreshing = Boolean(stand) && live && !settled(cv);
  return {
    cv: shown,
    loading,
    // A new read that failed leaves the saved copy, and says so.
    failed: !loading && (states.includes('failed') || (Boolean(stand) && live && settled(cv))),
    savedAt: stand ? stand.at : null,
    refreshing,
    retry: stand ? readNow : retry,
    readNow,
    fresh: complete(cv) ? cv : null,
    progress: cv,
  };
}
