/**
 * The web of connections, laid out as in Q-Mintership's Explorer: the account
 * in the middle, the accounts that paid it on the left, those it paid on the
 * right, and those paid both ways in a row below. The most payments first and
 * biggest. Each side is an arc and every line goes to its own place on it, so
 * no line crosses another or runs under a picture.
 */
import { sideOf, type History, type Peer, type Side } from './history';

const SIDE_MAX = 5;
const BOTH_MAX = 4;
const SIZE = { least: 32, most: 56 };
/** Between two neighbours' centres on a side, px. */
const GAP = 54;
/** Room above the highest one, and for the names under the lowest, px. */
const TOP = 34;
const UNDER = 58;

export type WebNode = Peer & {
  side: Side;
  /** A side's: from the middle (0) to the end of the arc (-1 left, 1 right). Below: across the whole width (0 to 1). */
  x: number;
  /** px from the top. */
  y: number;
  size: number;
};

export type Web = {
  nodes: WebNode[];
  height: number;
  /** The account's own place, px from the top. */
  middle: number;
  totals: Record<Side, number>;
};

export function webOf(history: Pick<History, 'peers' | 'peerTotals'>): Web {
  const of = (side: Side, max: number) => history.peers.filter((p) => sideOf(p) === side).slice(0, max);
  const left = of('in', SIDE_MAX);
  const right = of('out', SIDE_MAX);
  const below = of('both', BOTH_MAX);
  const most = Math.max(1, ...[...left, ...right, ...below].map((p) => p.count));
  // The area grows with the count.
  const size = (p: Peer) =>
    Math.round(most === 1 ? (SIZE.least + SIZE.most) / 2 : SIZE.least + Math.sqrt((p.count - 1) / (most - 1)) * (SIZE.most - SIZE.least));

  const rows = Math.max(left.length, right.length);
  // With a row below, the sides stay above the middle: the lines down have the lower half to themselves.
  const lowest = below.length ? 8 : ((rows - 1) * GAP) / 2;
  const highest = lowest - Math.max(0, rows - 1) * GAP;
  const reach = Math.max(130, Math.abs(highest), lowest) + 34;
  const middle = Math.max(TOP + SIZE.most / 2 - highest, 74);
  const place = (list: Peer[], side: 'in' | 'out'): WebNode[] =>
    list.map((p, i) => {
      // The shorter side is centred on the longer one.
      const y = highest + (i + (rows - list.length) / 2) * GAP;
      const x = Math.sqrt(1 - (y / reach) ** 2);
      return { ...p, side, x: side === 'in' ? -x : x, y: middle + y, size: size(p) };
    });

  const floor = middle + Math.max(lowest + 118, 126);
  // The most payments in the middle, the others outwards.
  const outwards: Peer[] = [];
  below.forEach((p, i) => (i % 2 ? outwards.push(p) : outwards.unshift(p)));
  const row = outwards.map((p, i): WebNode => {
    const x = (i + 0.5) / outwards.length;
    // A slight arc: the ends a little higher.
    return { ...p, side: 'both', x, y: floor - Math.abs(x - 0.5) * 36, size: size(p) };
  });

  const nodes = [...place(left, 'in'), ...place(right, 'out'), ...row];
  const height = below.length ? floor + UNDER : Math.max(middle + lowest + TOP + SIZE.most / 2, middle + 84);
  return { nodes, height: Math.round(height), middle: Math.round(middle), totals: history.peerTotals };
}
