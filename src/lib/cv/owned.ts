/** The names an account owns now, each with when and how it got it. */
import type { NameEvent } from './history';

export type OwnedName = { name: string; at: number | null; how: NameEvent['how'] | null };

/** The primary name, then the others from the first to the last; those with no date on record as the node lists them. */
export function ownedNames(owned: readonly string[], events: readonly NameEvent[], primary: string): OwnedName[] {
  const got = new Map<string, NameEvent>();
  // The last time it got a name: it may have sold it and bought it back.
  for (const e of events) if (e.at >= (got.get(e.name)?.at ?? 0)) got.set(e.name, e);
  const when = (n: OwnedName) => n.at ?? Number.MAX_SAFE_INTEGER;
  return owned
    .map((name) => ({ name, at: got.get(name)?.at ?? null, how: got.get(name)?.how ?? null }))
    .sort((a, b) => Number(b.name === primary) - Number(a.name === primary) || when(a) - when(b));
}
