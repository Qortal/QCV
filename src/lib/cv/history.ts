import { MINTER_GROUP } from '../minters';
import { familyOf, type Family } from './families';
import { atomic, QORT, QortLedger, toQort } from './qort';

/** A transaction as `/transactions/search` gives it: only the fields a CV uses. */
export type RawTx = {
  signature?: string;
  type?: string;
  timestamp?: number;
  /** PENDING, REJECTED and so on for one that needs a group's approval. */
  approvalStatus?: string;
  creatorAddress?: string;
  recipient?: string | null;
  /** Amounts are text: "1.50000000". */
  amount?: string;
  fee?: string;
  /** Missing for QORT. */
  assetId?: number | null;
  payments?: { recipient?: string; amount?: string; assetId?: number | null }[];
  seller?: string;
  haveAssetId?: number;
  wantAssetId?: number;
  groupId?: number;
  groupName?: string;
  member?: string;
  name?: string;
  newName?: string;
  assetName?: string;
};

export type NameEvent = { name: string; at: number; how: 'registered' | 'renamed' | 'bought' };

/** False for a transaction a group had to approve and didn't: it did nothing but cost its fee. */
const tookEffect = (tx: RawTx) => !tx.approvalStatus || tx.approvalStatus === 'NOT_REQUIRED' || tx.approvalStatus === 'APPROVED';

/** How `tx` gave the account a name, or null when it didn't. */
export function nameEventOf(tx: RawTx, address: string): NameEvent | null {
  const at = tx.timestamp ?? 0;
  if (tx.creatorAddress !== address || at <= 0 || !tookEffect(tx)) return null;
  if (tx.type === 'REGISTER_NAME' && tx.name) return { name: tx.name, at, how: 'registered' };
  if (tx.type === 'UPDATE_NAME' && tx.newName) return { name: tx.newName, at, how: 'renamed' };
  if (tx.type === 'BUY_NAME' && tx.name) return { name: tx.name, at, how: 'bought' };
  return null;
}

export const firstOf = (names: readonly NameEvent[]): NameEvent | null =>
  names.reduce<NameEvent | null>((first, n) => (first && first.at <= n.at ? first : n), null);

/** Another account it traded payments with: how many payments, and how many each way. */
export type Peer = {
  address: string;
  count: number;
  received: number;
  sent: number;
  /** The QORT in them. Not in a saved copy: anyone can write any figure in one, so it is always read from the chain. */
  qort?: { in: number; out: number };
};

/** Who paid whom: it received only, it sent only, or both. */
export type Side = 'in' | 'out' | 'both';

export function sideOf(peer: Peer): Side {
  return peer.received && peer.sent ? 'both' : peer.received ? 'in' : 'out';
}

/** What an account's transactions say, counted as they are read. */
export type History = {
  /** Transactions the account made itself. */
  made: number;
  /** Those by family. */
  families: Partial<Record<Family, number>>;
  /** Those by month (`monthIndex`). */
  months: ReadonlyMap<number, number>;
  /** Different days (UTC) with one. */
  activeDays: number;
  /** The newest of them. */
  lastActive: number | null;
  /** The oldest transaction read, by the account or to it. */
  oldest: number | null;
  /** Accounts it paid or was paid by, the most often first. */
  peers: Peer[];
  /** How many accounts on each side (a saved copy keeps only the first `peers` of each). */
  peerTotals: Record<Side, number>;
  names: NameEvent[];
  /** The first name it ever got; null when it isn't known. */
  firstName: NameEvent | null;
  groupsStarted: { name: string; at: number }[];
  /** The Q-Assets it created. */
  assetsIssued: { id: number; name: string; at: number }[];
  /** The last time it was made an admin of the MINTER group. */
  minterAdminAt: number | null;
};

/** Who an account traded payments with. */
export type Peers = Pick<History, 'peers' | 'peerTotals'>;

/** How many accounts that is, on every side. */
export const peerCount = ({ peerTotals: t }: Peers) => t.in + t.out + t.both;

/** False for a saved copy: it has the first few of each side, without the QORT. */
export const isWhole = (p: Peers) => p.peers.length >= peerCount(p) && p.peers.every((x) => x.qort);

/** What puts a connection first: the QORT that went either way, or the number of payments. */
export type Order = 'qort' | 'payments';

/** What `order` goes by; 0 QORT while it isn't known. */
export const weightOf = (p: Peer, order: Order) => (order === 'payments' ? p.count : p.qort ? p.qort.in + p.qort.out : 0);

/** The heaviest first; as many QORT: the most payments. */
export const inOrder = (peers: readonly Peer[], order: Order): Peer[] =>
  [...peers].sort((a, b) => weightOf(b, order) - weightOf(a, order) || b.count - a.count);

/** Months since year 0 (UTC). */
export function monthIndex(at: number): number {
  const d = new Date(at);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

export function monthStart(index: number): number {
  return Date.UTC(Math.floor(index / 12), index % 12, 1);
}

const DAY = 86_400_000;
/** Groups owned by nobody have this owner; it also stands for a trade contract's payout. */
const NULL_ACCOUNT = 'QdSnUy6sUiEnaN87dWmE92g1uQjrvPgrWG';

/** Accounts only: a trade contract's address starts with "A". */
function isPerson(address: string | null | undefined): address is string {
  return Boolean(address) && address!.startsWith('Q') && address !== NULL_ACCOUNT;
}

/**
 * Counts an account's transactions page by page. Only what the account did
 * itself counts as its activity: anyone can invite or pay an account, and
 * that says nothing about it.
 */
export class HistoryCounter {
  private readonly seen = new Set<string>();
  private readonly days = new Set<number>();
  private readonly peers = new Map<string, Peer & { atoms: { in: bigint; out: bigint } }>();
  private readonly months = new Map<number, number>();
  private readonly families: Partial<Record<Family, number>> = {};
  private readonly names: NameEvent[] = [];
  private readonly groupsStarted: { name: string; at: number }[] = [];
  private readonly assetsIssued: { id: number; name: string; at: number }[] = [];
  private made = 0;
  private lastActive: number | null = null;
  private oldest: number | null = null;
  private minterAdminAt: number | null = null;

  /** The QORT they moved. */
  readonly qort: QortLedger;

  constructor(private readonly address: string) {
    this.qort = new QortLedger(address);
  }

  add(page: readonly RawTx[]): void {
    for (const tx of page) this.addOne(tx);
  }

  private addOne(tx: RawTx): void {
    const at = tx.timestamp ?? 0;
    if (!tx.type || !tx.signature || at <= 0 || this.seen.has(tx.signature)) return;
    this.seen.add(tx.signature);
    this.oldest = Math.min(this.oldest ?? at, at);
    const took = tookEffect(tx);
    this.qort.add(tx, took);

    if (tx.type === 'ADD_GROUP_ADMIN' && tx.groupId === MINTER_GROUP && tx.member === this.address && took) {
      this.minterAdminAt = Math.max(this.minterAdminAt ?? 0, at);
    }
    const [way, side] = tx.creatorAddress === this.address ? (['sent', 'out'] as const) : (['received', 'in'] as const);
    for (const [address, atoms] of this.paymentsOf(tx)) {
      const peer = this.peers.get(address) ?? { address, count: 0, received: 0, sent: 0, atoms: { in: 0n, out: 0n } };
      peer.count += 1;
      peer[way] += 1;
      if (took) peer.atoms[side] += atoms;
      this.peers.set(address, peer);
    }

    if (tx.creatorAddress !== this.address) return;
    this.made += 1;
    const family = familyOf(tx.type);
    this.families[family] = (this.families[family] ?? 0) + 1;
    const month = monthIndex(at);
    this.months.set(month, (this.months.get(month) ?? 0) + 1);
    this.days.add(Math.floor(at / DAY));
    this.lastActive = Math.max(this.lastActive ?? 0, at);

    const named = nameEventOf(tx, this.address);
    if (named) this.names.push(named);
    if (tx.type === 'CREATE_GROUP' && tx.groupName && took) this.groupsStarted.push({ name: tx.groupName, at });
    if (tx.type === 'ISSUE_ASSET' && tx.assetId && tx.assetName && took) this.assetsIssued.push({ id: tx.assetId, name: tx.assetName.trim(), at });
  }

  /** The other side of a payment (many, for one to many), with the QORT each paid or got: none in one of a Q-Asset. */
  private paymentsOf(tx: RawTx): Map<string, bigint> {
    const out = new Map<string, bigint>();
    if (familyOf(tx.type ?? '') !== 'payments') return out;
    const from = tx.creatorAddress;
    for (const p of tx.type === 'MULTI_PAYMENT' ? (tx.payments ?? []) : [tx]) {
      const other = from === this.address ? p.recipient : p.recipient === this.address ? from : null;
      if (!isPerson(other) || other === this.address) continue;
      out.set(other, (out.get(other) ?? 0n) + ((p.assetId ?? QORT) === QORT ? atomic(p.amount) : 0n));
    }
    return out;
  }

  /** How many different transactions it has counted. */
  get read(): number {
    return this.seen.size;
  }

  result(): History {
    const peers = [...this.peers.values()]
      .map(({ atoms, ...p }): Peer => ({ ...p, qort: { in: toQort(atoms.in), out: toQort(atoms.out) } }))
      .sort((a, b) => b.count - a.count || a.address.localeCompare(b.address));
    const peerTotals: Record<Side, number> = { in: 0, out: 0, both: 0 };
    for (const peer of peers) peerTotals[sideOf(peer)] += 1;
    return {
      made: this.made,
      families: { ...this.families },
      months: new Map(this.months),
      activeDays: this.days.size,
      lastActive: this.lastActive,
      oldest: this.oldest,
      peers,
      peerTotals,
      names: [...this.names],
      firstName: firstOf(this.names),
      groupsStarted: [...this.groupsStarted],
      assetsIssued: [...this.assetsIssued],
      minterAdminAt: this.minterAdminAt,
    };
  }
}
