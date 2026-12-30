/** Works out the QORT an account minted, once all of its transactions are counted (`qort.ts`). */
import { getJson, getList, mapSome } from '../node';
import type { HistoryCounter, RawTx } from './history';
import { atomic, orderMoved, toQort, type AssetOrder, type AssetTrade } from './qort';

const TRIES = 4;

async function readOrder(id: string, signal: AbortSignal): Promise<bigint> {
  const [order, trades] = await Promise.all([
    getJson<AssetOrder>(`/assets/order/${id}`, signal),
    getList<AssetTrade>(`/assets/order/${id}/trades?limit=0`, signal),
  ]);
  return orderMoved(id, order, trades);
}

/**
 * QORT minted, or null when it can't be told. The balance and the
 * transactions must be from the same moment: the newest ones are read again
 * after the balance, and both once more if any had come in between.
 */
export async function readMinted(address: string, counter: HistoryCounter, signal: AbortSignal): Promise<number | null> {
  const account = await getJson<{ blocksMinted?: number; blocksMintedAdjustment?: number }>(`/addresses/${address}`, signal);
  // Holders of legacy QORA were given QORT too: that isn't minting.
  if ((account.blocksMinted ?? 0) + (account.blocksMintedAdjustment ?? 0) <= 0 && !counter.qort.shared) return 0;
  for (let i = 0; i < TRIES; i++) {
    const balance = atomic(await getJson<number>(`/addresses/balance/${address}`, signal));
    const before = counter.read;
    counter.add(
      await getList<RawTx>(`/transactions/search?address=${address}&confirmationStatus=CONFIRMED&limit=100&reverse=true`, signal),
    );
    if (counter.read !== before) continue;
    const orders = await mapSome(counter.qort.orders, 4, (id) => readOrder(id, signal));
    if (orders.includes(null)) throw new Error('An asset order could not be read.');
    const minted = balance - counter.qort.moved - orders.reduce<bigint>((sum, o) => sum + (o ?? 0n), 0n);
    return minted < 0n ? null : toQort(minted);
  }
  throw new Error('Its transactions kept changing.');
}
