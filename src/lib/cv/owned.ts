/** The names an account owns now, each with when and how it got it, and how much it published under it. */
import type { NameEvent } from './history';

export type OwnedName = { name: string; at: number | null; how: NameEvent['how'] | null; works: number };

/** The primary name, then the ones it publishes under most; the same number, or none counted: from the first it got to the last. */
export function ownedNames(
  owned: readonly string[],
  events: readonly NameEvent[],
  primary: string,
  works: ReadonlyMap<string, number> = new Map(),
): OwnedName[] {
  const got = new Map<string, NameEvent>();
  // The last time it got a name: it may have sold it and bought it back.
  for (const e of events) if (e.at >= (got.get(e.name)?.at ?? 0)) got.set(e.name, e);
  const when = (n: OwnedName) => n.at ?? Number.MAX_SAFE_INTEGER;
  return owned
    .map((name) => ({ name, at: got.get(name)?.at ?? null, how: got.get(name)?.how ?? null, works: works.get(name) ?? 0 }))
    .sort((a, b) => Number(b.name === primary) - Number(a.name === primary) || b.works - a.works || when(a) - when(b));
}
