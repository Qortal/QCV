/**
 * QORT, added up from an account's transactions. The chain keeps no record of
 * what an account earned by minting: it is what the balance holds beyond all
 * that its transactions moved (block rewards, with the fees in them).
 */
import type { RawTx } from './history';

/** The chain counts QORT in hundred-millionths. */
const UNIT = 100_000_000n;
/** Its asset id. */
export const QORT = 0;

/** "1.5" as 150000000n; 0n for anything that isn't an amount. */
export function atomic(value: unknown): bigint {
  const text = typeof value === 'number' ? value.toFixed(8) : typeof value === 'string' ? value.trim() : '';
  const m = /^(-?)(\d+)(?:\.(\d{1,8}))?$/.exec(text);
  if (!m) return 0n;
  const sum = BigInt(m[2]!) * UNIT + BigInt((m[3] ?? '').padEnd(8, '0'));
  return m[1] ? -sum : sum;
}

export const toQort = (value: bigint): number => Number(value) / Number(UNIT);

/** The QORT an account's transactions moved, counted as they are read. Give it each transaction once. */
export class QortLedger {
  /** All that came in, less all that went out. */
  moved = 0n;
  /** Its asset orders with QORT on one side: trades settle them without a transaction of its own. */
  readonly orders: string[] = [];
  /** It has been part of a reward share, so it may have minted. */
  shared = false;

  constructor(private readonly address: string) {}

  /** `took`: false for a transaction that a group didn't approve; only its fee was paid. */
  add(tx: RawTx, took: boolean): void {
    const mine = tx.creatorAddress === this.address;
    if (mine && tx.type !== 'GENESIS') this.moved -= atomic(tx.fee);
    if (tx.type === 'REWARD_SHARE') this.shared = true;
    if (!took) return;
    switch (tx.type) {
      case 'PAYMENT':
        this.pay(mine, tx.recipient, tx.amount);
        break;
      case 'TRANSFER_ASSET':
      case 'MESSAGE':
        this.pay(mine, tx.recipient, tx.amount, tx.assetId);
        break;
      case 'MULTI_PAYMENT':
      case 'ARBITRARY':
        for (const p of tx.payments ?? []) this.pay(mine, p.recipient, p.amount, p.assetId);
        break;
      // What the chain began with, and what a trade contract paid out (its own ones pay back what was left).
      case 'GENESIS':
      case 'AT':
        this.pay(false, tx.recipient, tx.amount, tx.assetId);
        break;
      case 'DEPLOY_AT':
        if (mine) this.pay(true, null, tx.amount, tx.assetId);
        break;
      case 'BUY_NAME':
        this.pay(mine, tx.seller, tx.amount);
        break;
      case 'CREATE_ASSET_ORDER':
        if (mine && tx.signature && (tx.haveAssetId === QORT || tx.wantAssetId === QORT)) this.orders.push(tx.signature);
        break;
    }
  }

  private pay(mine: boolean, to: string | null | undefined, amount: unknown, assetId: number | null = QORT): void {
    if ((assetId ?? QORT) !== QORT) return;
    if (mine) this.moved -= atomic(amount);
    if (to === this.address) this.moved += atomic(amount);
  }
}

/** An asset order, as `/assets/order/<id>` gives it. */
export type AssetOrder = {
  haveAssetId: number;
  wantAssetId: number;
  amount: string;
  price: string;
  fulfilled: string;
  isClosed: boolean;
  isFulfilled: boolean;
  /** The asset `amount` is in: the wanted one for newer orders. */
  amountAssetId?: number;
};

export type AssetTrade = {
  initiatingOrderId: string;
  targetAmount: string;
  initiatorAmount: string;
  initiatorSaving?: string;
};

/** The node rounds what an order costs up. */
const times = (a: bigint, b: bigint) => (a * b + UNIT - 1n) / UNIT;

/**
 * The QORT an asset order moved for the account that placed it. Selling QORT:
 * taken when placed, and what was saved or left over came back. Buying QORT:
 * each trade paid it.
 */
export function orderMoved(id: string, order: AssetOrder, trades: readonly AssetTrade[]): bigint {
  let moved = 0n;
  if (order.wantAssetId === QORT) {
    for (const t of trades) moved += atomic(t.initiatingOrderId === id ? t.targetAmount : t.initiatorAmount);
  }
  if (order.haveAssetId === QORT) {
    const price = atomic(order.price);
    const cost = (amount: bigint) => (order.amountAssetId === order.wantAssetId ? times(amount, price) : amount);
    moved -= cost(atomic(order.amount));
    for (const t of trades) if (t.initiatingOrderId === id) moved += atomic(t.initiatorSaving);
    if (order.isClosed && !order.isFulfilled) moved += cost(atomic(order.amount) - atomic(order.fulfilled));
  }
  return moved;
}
