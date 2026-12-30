/** Who is in the MINTER group, and who may nominate for it. */
import { getJson, getList } from './node';

/** The MINTER group. */
export const MINTER_GROUP = 694;
/** Q-Mintership's rule: a minter can nominate from this level, a Minter Admin at any. */
export const NOMINATE_FROM_LEVEL = 5;

/** A CV's QORT, held and minted, is for MINTER members from this level. */
export const QORT_FROM_LEVEL = 5;

const KEEP_MS = 5 * 60_000;
let roster: { read: Promise<Map<string, number>>; at: number } | null = null;

async function readRoster(): Promise<Map<string, number>> {
  const members = new Map<string, number>();
  for (let offset = 0; offset < 50_000; offset += 1_000) {
    const page = await getJson<{ members?: { member?: string; joined?: number }[] }>(
      `/groups/members/${MINTER_GROUP}?limit=1000&offset=${offset}`,
    );
    const rows = page.members ?? [];
    for (const row of rows) if (row.member) members.set(row.member, row.joined ?? 0);
    if (rows.length < 1_000) break;
  }
  return members;
}

/** Every member's address, with when they joined. */
export function minters(): Promise<Map<string, number>> {
  if (!roster || Date.now() - roster.at > KEEP_MS) {
    const read = readRoster();
    const asked = { read, at: Date.now() };
    roster = asked;
    read.catch(() => {
      if (roster === asked) roster = null;
    });
  }
  return roster.read;
}

/** The person using QCV. */
export type Viewer = { address: string; level: number; minter: boolean; minterAdmin: boolean };

export function canNominate(viewer: Viewer | null): boolean {
  return Boolean(viewer && (viewer.minterAdmin || (viewer.minter && viewer.level >= NOMINATE_FROM_LEVEL)));
}

export function seesQort(viewer: Viewer | null): boolean {
  return Boolean(viewer?.minter && viewer.level >= QORT_FROM_LEVEL);
}

export async function readViewer(address: string): Promise<Viewer> {
  const [account, groups] = await Promise.all([
    getJson<{ level?: number }>(`/addresses/${address}`),
    getList<{ groupId?: number; isAdmin?: boolean }>(`/groups/member/${address}`),
  ]);
  const minter = groups.find((g) => g.groupId === MINTER_GROUP);
  return { address, level: account.level ?? 0, minter: Boolean(minter), minterAdmin: Boolean(minter?.isAdmin) };
}

/** Q-Mintership's nomination form, filled in with this account. */
export function nominateLink(address: string): string {
  return `qortal://APP/Q-Mintership/nominate?who=${encodeURIComponent(address)}`;
}

/** The account in Q-Mintership's Explorer. */
export function explorerLink(address: string): string {
  return `qortal://APP/Q-Mintership/explorer/account/${encodeURIComponent(address)}`;
}

/** One asset it holds, in the Explorer. */
export function assetLink(address: string, asset: number): string {
  return `${explorerLink(address)}/assets?asset=${asset}`;
}
