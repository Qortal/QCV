/** Reads an account's CV from the node, part by part, and says so as each part arrives. */
import { useCallback, useEffect, useState } from 'react';
import { getJson, getList } from '../node';
import { MINTER_GROUP, minters } from '../minters';
import { primaryName } from '../names';
import { HistoryCounter, type History, type RawTx } from './history';
import { workOf, type Resource, type Work } from './work';
import type { CvFacts, Group } from './profile';

export type PartState = 'reading' | 'done' | 'failed';

export type Cv = CvFacts & {
  address: string;
  /** The primary name has been read. */
  named: boolean;
  parts: { account: PartState; history: PartState; groups: PartState; work: PartState };
  /** Counted so far, for the progress line. */
  readTx: number;
  readQdn: number;
};

const TX_PAGE = 5_000;
/** The most transactions read for one CV: the newest ones. */
const TX_MAX = 20_000;
const QDN_PAGE = 5_000;
const QDN_MAX = 20_000;
/** The node takes as long for one name as for hundreds: as many go in one search as its address can hold. */
const NAMES_LENGTH = 6_000;

const KEEP_MS = 5 * 60_000;
const KEEP_MAX = 20;
const finished = new Map<string, { cv: Cv; at: number }>();

function start(address: string): Cv {
  return {
    address,
    name: '',
    named: false,
    parts: { account: 'reading', history: 'reading', groups: 'reading', work: 'reading' },
    standing: null,
    firstSeen: null,
    history: null,
    capped: false,
    groups: null,
    work: null,
    readTx: 0,
    readQdn: 0,
  };
}

/** The CV read less than five minutes ago, if any. */
function recent(address: string): Cv | null {
  const kept = finished.get(address);
  if (!kept || Date.now() - kept.at > KEEP_MS) return null;
  return kept.cv;
}

function keep(cv: Cv): void {
  finished.delete(cv.address);
  finished.set(cv.address, { cv, at: Date.now() });
  if (finished.size > KEEP_MAX) finished.delete(finished.keys().next().value!);
}

type RawGroup = { groupId?: number; groupName?: string; memberCount?: number; owner?: string; isAdmin?: boolean };

async function readGroups(address: string, signal: AbortSignal) {
  const rows = await getList<RawGroup>(`/groups/member/${address}`, signal);
  const groups: Group[] = rows
    .filter((g) => g.groupId && g.groupName)
    .map((g) => ({
      id: g.groupId!,
      name: g.groupName!.trim(),
      members: g.memberCount ?? 0,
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
  }
  return { history, capped, firstSeen };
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
  const names = (await getList<{ name?: string }>(`/names/address/${address}?limit=0`, signal))
    .map((n) => n.name?.trim() ?? '')
    .filter(Boolean);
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

/** Reads everything; `onChange` gets the CV after each part. Never rejects: a part that failed says so. */
async function load(address: string, signal: AbortSignal, onChange: (cv: Cv) => void): Promise<void> {
  let cv = start(address);
  const set = (change: Partial<Cv>, parts: Partial<Cv['parts']> = {}) => {
    if (signal.aborted) return;
    cv = { ...cv, ...change, parts: { ...cv.parts, ...parts } };
    onChange(cv);
  };

  const naming = primaryName(address)
    .then((name) => set({ name, named: true }))
    .catch(() => set({ named: true }));

  const account = getJson<{ level?: number; blocksMinted?: number }>(
    `/addresses/${address}`,
    signal,
  );
  const groups = readGroups(address, signal);
  const standing = Promise.all([account, groups]).then(([a, g]) => {
    set({
      standing: {
        level: a.level ?? 0,
        blocksMinted: a.blocksMinted ?? 0,
        minter: g.minter,
        minterAdmin: g.minterAdmin,
        joinedMinterAt: g.joinedMinterAt,
      },
    }, { account: 'done' });
  }).catch(() => set({}, { account: 'failed' }));
  const grouped = groups
    .then((g) => set({ groups: g.groups }, { groups: 'done' }))
    .catch(() => set({}, { groups: 'failed' }));

  const reading = readHistory(address, signal, (readTx) => set({ readTx }));
  const historied = reading
    .then((h) => set(h, { history: 'done' }))
    .catch(() => set({}, { history: 'failed' }));
  const worked = Promise.all([readResources(address, signal, (readQdn) => set({ readQdn })), reading])
    .then(([resources, { history }]) => {
      const work: Work = workOf(ownResources(resources, history));
      set({ work }, { work: 'done' });
    })
    .catch(() => set({}, { work: 'failed' }));

  await Promise.all([naming, standing, grouped, historied, worked]);
  if (!signal.aborted && Object.values(cv.parts).every((p) => p === 'done')) keep(cv);
}

/** The account's CV, read as the component shows it (one component per account: key it by address). */
export function useCv(address: string): { cv: Cv; loading: boolean; failed: boolean; retry: () => void } {
  const [cv, setCv] = useState<Cv>(() => recent(address) ?? start(address));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt === 0 && recent(address)) return;
    const ctl = new AbortController();
    void load(address, ctl.signal, setCv);
    return () => ctl.abort();
  }, [address, attempt]);
  const retry = useCallback(() => {
    setCv(start(address));
    setAttempt((n) => n + 1);
  }, [address]);
  const states = Object.values(cv.parts);
  const loading = !cv.named || states.includes('reading');
  return { cv, loading, failed: !loading && states.includes('failed'), retry };
}
