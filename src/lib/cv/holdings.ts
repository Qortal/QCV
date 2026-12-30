/** What an account holds now: QORT, and Q-Assets with their share of all there is. */
import { assetImageName, assetImageOf, type ImageRef } from '../images';
import { namesOwnedBy, primaryName } from '../names';
import { getList } from '../node';

export type Asset = {
  id: number;
  name: string;
  amount: number;
  /** Percent of all there is, or null when the chain doesn't say how many there are. */
  share: number | null;
  /** The account owns the asset itself, not just some of it. */
  owner: boolean;
  image: ImageRef;
};

export type Holdings = { qort: number; assets: Asset[] };

export type RawBalance = { assetId?: number; assetName?: string; balance?: string };
export type RawAsset = { assetId?: number; owner?: string; quantity?: number };

const QORT = 0;
/** "QORT-from-QORA": the chain's tally of QORT already paid out, not something held. */
const TALLY = 2;

/** The Q-Assets in `balances`, the biggest share of one first: an asset someone was sent a crumb of comes last. */
export function assetsOf(balances: readonly RawBalance[], all: ReadonlyMap<number, RawAsset>, address: string): Omit<Asset, 'image'>[] {
  return balances
    .flatMap((b) => {
      const id = b.assetId ?? QORT;
      const amount = Number(b.balance);
      // eslint-disable-next-line no-control-regex
      const name = (b.assetName ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim() || `Asset ${id}`;
      if (id === QORT || id === TALLY || !(amount > 0)) return [];
      const about = all.get(id);
      const total = (about?.quantity ?? 0) / 1e8;
      return [{ id, name, amount, share: total > 0 ? Math.min(100, (amount / total) * 100) : null, owner: about?.owner === address }];
    })
    .sort((a, b) => Number(b.owner) - Number(a.owner) || (b.share ?? 0) - (a.share ?? 0) || a.id - b.id);
}

/** Read once in a while: the same for every account. */
function kept<T>(read: () => Promise<T>, ms = 30 * 60_000): () => Promise<T> {
  let last: { value: Promise<T>; at: number } | null = null;
  return () => {
    if (!last || Date.now() - last.at > ms) {
      const asked = { value: read(), at: Date.now() };
      last = asked;
      asked.value.catch(() => {
        if (last === asked) last = null;
      });
    }
    return last.value;
  };
}

const allAssets = kept(async () => {
  const rows = await getList<RawAsset>('/assets?includeData=false&limit=0');
  return new Map(rows.map((a) => [a.assetId ?? QORT, a]));
});

/** Who published a picture for an asset, by the picture's identifier. */
const assetPictures = kept(async () => {
  const rows = await getList<{ name?: string; identifier?: string }>(
    '/arbitrary/resources/search?service=IMAGE&identifier=asset&prefix=true&mode=ALL&excludeblocked=true&limit=1000',
  );
  const out = new Map<string, string[]>();
  for (const r of rows) if (r.name && r.identifier) out.set(r.identifier, [...(out.get(r.identifier) ?? []), r.name]);
  return out;
});

/** The asset's picture as its owner published it: anyone can publish one under the same identifier. */
async function pictureFor(asset: Omit<Asset, 'image'>, owner: string | undefined, by: ReadonlyMap<string, string[]>): Promise<ImageRef> {
  const names = by.get(assetImageName(asset.id, asset.name));
  if (!names || !owner) return '';
  const primary = await primaryName(owner);
  const name = names.includes(primary) ? primary : (await namesOwnedBy(owner)).find((n) => names.includes(n));
  return name ? assetImageOf(name, asset.id, asset.name) : '';
}

export async function readHoldings(address: string, signal: AbortSignal): Promise<Holdings> {
  const [balances, all, pictures] = await Promise.all([
    getList<RawBalance>(`/assets/balances?address=${address}&excludeZero=true&limit=0`, signal),
    // Without these an asset still has its name and amount.
    allAssets().catch(() => new Map<number, RawAsset>()),
    assetPictures().catch(() => new Map<string, string[]>()),
  ]);
  return {
    qort: Number(balances.find((b) => b.assetId === QORT)?.balance ?? 0) || 0,
    assets: await Promise.all(
      assetsOf(balances, all, address).map(async (a) => ({
        ...a,
        image: await pictureFor(a, all.get(a.id)?.owner, pictures).catch(() => ''),
      })),
    ),
  };
}
