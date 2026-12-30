/** Accounts and their names: only an account's primary name is ever shown for it. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { getJson, getList, isAddress, NodeError } from './node';

/** '' when the account has no primary name. */
const known = new Map<string, string>();
const asking = new Map<string, Promise<string>>();
const listeners = new Set<() => void>();

/** The account's primary name, or ''. Asked once per visit; a failed ask rejects and is asked again next time. */
export function primaryName(address: string): Promise<string> {
  const name = known.get(address);
  if (name !== undefined) return Promise.resolve(name);
  let ask = asking.get(address);
  if (!ask) {
    ask = getJson<{ name?: string }>(`/names/primary/${encodeURIComponent(address)}`)
      .catch((e: unknown) => {
        // The node answers "name unknown" with an error status for an account without one.
        if (e instanceof NodeError && e.status >= 400 && e.status < 500) return {};
        throw e;
      })
      .then((r: { name?: string }) => {
        const found = r.name?.trim() ?? '';
        known.set(address, found);
        listeners.forEach((fn) => fn());
        return found;
      })
      .finally(() => asking.delete(address));
    asking.set(address, ask);
  }
  return ask;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The account's primary name as it is known now: undefined until read, '' when it has none. */
export function usePrimaryName(address: string): string | undefined {
  useEffect(() => {
    if (address) primaryName(address).catch(() => undefined);
  }, [address]);
  return useSyncExternalStore(subscribe, () => known.get(address));
}

/** Asked for at once: the page's own reads need the node too. */
const TOGETHER = 6;

/** The primary names of many accounts, as they come in; `left` is how many are still asked for. Null asks for none. */
export function useNames(addresses: readonly string[] | null): { names: ReadonlyMap<string, string>; left: number } {
  const key = addresses?.join() ?? '';
  const [left, setLeft] = useState(0);
  useEffect(() => {
    let stopped = false;
    const queue = key ? key.split(',').filter((a) => !known.has(a)) : [];
    let to = queue.length;
    setLeft(to);
    const work = async () => {
      for (let a = queue.shift(); a && !stopped; a = queue.shift()) {
        await primaryName(a).catch(() => undefined);
        to -= 1;
        if (!stopped) setLeft(to);
      }
    };
    for (let i = 0; i < TOGETHER; i++) void work();
    return () => {
      stopped = true;
    };
  }, [key]);
  return { names: known, left };
}

/** Every name the account owns now. */
export async function namesOwnedBy(address: string, signal?: AbortSignal): Promise<string[]> {
  return (await getList<{ name?: string }>(`/names/address/${address}?limit=0`, signal))
    .map((n) => n.name?.trim() ?? '')
    .filter(Boolean);
}

/** The account behind a name or address, or null when there is none. */
export async function findAccount(text: string, signal?: AbortSignal): Promise<string | null> {
  const query = text.trim();
  if (!query) return null;
  try {
    if (isAddress(query)) {
      const account = await getJson<{ address?: string }>(`/addresses/${query}`, signal);
      return account.address ?? null;
    }
    // The node matches a name whatever its capitals.
    const name = await getJson<{ owner?: string }>(`/names/${encodeURIComponent(query)}`, signal);
    return name.owner ?? null;
  } catch (e) {
    if (e instanceof NodeError && e.status >= 400 && e.status < 500) return null;
    throw e;
  }
}

export type NameHit = { name: string; owner: string };

/** Names that start with what was typed: an exact one first, then the shortest; one for each account. */
export function rankNames(hits: readonly NameHit[], query: string, max: number): NameHit[] {
  const q = query.trim().toLowerCase();
  const sorted = hits
    .filter((h) => h.name && h.owner)
    .sort((a, b) => {
      const exact = Number(b.name.toLowerCase() === q) - Number(a.name.toLowerCase() === q);
      return exact || a.name.length - b.name.length || a.name.localeCompare(b.name);
    });
  const owners = new Set<string>();
  const out: NameHit[] = [];
  for (const hit of sorted) {
    if (owners.has(hit.owner)) continue;
    owners.add(hit.owner);
    out.push(hit);
    if (out.length === max) break;
  }
  return out;
}

export async function suggestNames(query: string, signal?: AbortSignal, max = 6): Promise<NameHit[]> {
  const q = encodeURIComponent(query.trim());
  const [exact, starting] = await Promise.all([
    // The search lists names from A to Z, so the exact one can be past its end.
    getJson<NameHit>(`/names/${q}`, signal).catch((e: unknown) => {
      if (e instanceof NodeError && e.status > 0) return null;
      throw e;
    }),
    getList<NameHit>(`/names/search?query=${q}&prefix=true&limit=40`, signal),
  ]);
  return rankNames(exact ? [exact, ...starting] : starting, query, max);
}
