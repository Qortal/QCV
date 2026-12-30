/**
 * The web of connections, laid out as in Q-Mintership's Explorer: the account
 * in the middle, the accounts that paid it on the left, those it paid on the
 * right, and those paid both ways below: a few in a row, more on both sides
 * of the lower half. The most payments first and biggest. Each side is an arc
 * and every line goes to its own place on it, so no line crosses another or
 * runs under a picture.
 */
import { sideOf, type Peer, type Peers, type Side } from './history';

/** How many on each side, at first and when asked for more. */
const SHOWN = { in: 5, out: 5, both: 6 };
const MORE = { in: 10, out: 10, both: 10 };
/** The most that fit in a row below. */
const ROW_MAX = 4;
const SIZE = { least: 32, most: 56 };
/** Between two neighbours' centres on a side, px. */
const GAP = 54;
/** Room above the highest one, and for the names under the lowest, px. */
const TOP = 34;
const UNDER = 58;

export type WebNode = Peer & {
  side: Side;
  place: 'left' | 'right' | 'below';
  /** Left or right: from the middle (0) to the end of the arc (-1 left, 1 right). Below: across the whole width (0 to 1). */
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

export function webOf(history: Peers, more = false): Web {
  const max = more ? MORE : SHOWN;
  const of = (side: Side) => history.peers.filter((p) => sideOf(p) === side).slice(0, max[side]);
  const left = of('in');
  const right = of('out');
  const both = of('both');
  const most = Math.max(1, ...[...left, ...right, ...both].map((p) => p.count));
  // The area grows with the count.
  const size = (p: Peer) =>
    Math.round(most === 1 ? (SIZE.least + SIZE.most) / 2 : SIZE.least + Math.sqrt((p.count - 1) / (most - 1)) * (SIZE.most - SIZE.least));

  const rows = Math.max(left.length, right.length);
  // With others below, the sides stay above the middle: the lines down have the lower half to themselves.
  const lowest = both.length ? 8 : ((rows - 1) * GAP) / 2;
  const highest = lowest - Math.max(0, rows - 1) * GAP;
  const reach = Math.max(130, Math.abs(highest), lowest) + 34;
  const middle = Math.max(TOP + SIZE.most / 2 - highest, 74);
  const arc = (p: Peer, side: Side, place: 'left' | 'right', y: number, end: number): WebNode => {
    const x = Math.sqrt(1 - (y / end) ** 2);
    return { ...p, side, place, x: place === 'left' ? -x : x, y: middle + y, size: size(p) };
  };
  // The shorter side is centred on the longer one.
  const side = (list: Peer[], name: 'in' | 'out', place: 'left' | 'right') =>
    list.map((p, i) => arc(p, name, place, highest + (i + (rows - list.length) / 2) * GAP, reach));
  const sides = [...side(left, 'in', 'left'), ...side(right, 'out', 'right')];
  const web = (nodes: WebNode[], height: number): Web => ({
    nodes,
    height: Math.round(height),
    middle: Math.round(middle),
    totals: history.peerTotals,
  });
  if (!both.length) return web(sides, Math.max(middle + lowest + TOP + SIZE.most / 2, middle + 84));

  if (both.length > ROW_MAX) {
    // From the sides' ends down, left and right in turn.
    const first = lowest + GAP;
    const last = first + (Math.ceil(both.length / 2) - 1) * GAP;
    const end = Math.max(130, last) + 34;
    const lower = both.map((p, i) => arc(p, 'both', i % 2 ? 'right' : 'left', first + Math.floor(i / 2) * GAP, end));
    return web([...sides, ...lower], middle + last + SIZE.most / 2 + 6);
  }

  const floor = middle + Math.max(lowest + 118, 126);
  // The most payments in the middle, the others outwards.
  const outwards: Peer[] = [];
  both.forEach((p, i) => (i % 2 ? outwards.push(p) : outwards.unshift(p)));
  const row = outwards.map((p, i): WebNode => {
    const x = (i + 0.5) / outwards.length;
    // A slight arc: the ends a little higher.
    return { ...p, side: 'both', place: 'below', x, y: floor - Math.abs(x - 0.5) * 36, size: size(p) };
  });
  return web([...sides, ...row], floor + UNDER);
}
