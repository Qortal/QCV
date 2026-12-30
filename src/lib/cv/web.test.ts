import { describe, expect, it } from 'vitest';
import type { Peer } from './history';
import { webOf } from './web';

const peers = (n: number, received: number, sent: number, tag: string): Peer[] =>
  Array.from({ length: n }, (_, i) => ({
    address: `${tag}${i}`,
    count: (received + sent) * (n - i),
    received: received * (n - i),
    sent: sent * (n - i),
  }));
const web = (list: Peer[], more = false) => webOf({ peers: list, peerTotals: { in: 0, out: 0, both: 0 } }, 'payments', more);

describe('webOf', () => {
  it('puts who paid it on the left, who it paid on the right, and both ways below', () => {
    const { nodes, middle } = web([...peers(3, 1, 0, 'in'), ...peers(3, 0, 1, 'out'), ...peers(3, 2, 1, 'both')]);
    expect(nodes.filter((n) => n.side === 'in').every((n) => n.x < 0)).toBe(true);
    expect(nodes.filter((n) => n.side === 'out').every((n) => n.x > 0)).toBe(true);
    expect(nodes.filter((n) => n.side === 'both').every((n) => n.y > middle + 80)).toBe(true);
  });

  it.each([
    [1, 0, 0],
    [0, 0, 1],
    [5, 1, 0],
    [2, 5, 4],
    [0, 0, 5],
    [1, 5, 7],
    [30, 30, 30],
  ])('keeps everyone apart, inside, and clear of the middle (%i, %i, %i)', (a, b, c) => {
    for (const more of [false, true]) {
      const { nodes, height, middle } = web([...peers(a, 1, 0, 'in'), ...peers(b, 0, 1, 'out'), ...peers(c, 1, 1, 'both')], more);
      // As narrow as the PDF's column: 456 px, with 122 px a side for the names.
      const at = nodes.map((n) => ({ ...n, px: n.place === 'below' ? n.x * 456 : 228 + n.x * (228 - 122) }));
      for (const n of at) {
        expect(n.y - n.size / 2).toBeGreaterThanOrEqual(0);
        expect(n.y + n.size / 2).toBeLessThanOrEqual(height);
        expect(Math.hypot(n.px - 228, n.y - middle)).toBeGreaterThan(46 + n.size / 2);
        for (const m of at) if (m !== n) expect(Math.hypot(n.px - m.px, n.y - m.y)).toBeGreaterThanOrEqual((n.size + m.size) / 2 - 3);
      }
      const max = more ? 10 : 5;
      expect(nodes.length).toBe(Math.min(a, max) + Math.min(b, max) + Math.min(c, more ? 10 : 6));
      // A page of a PDF holds it whole.
      expect(height).toBeLessThan(960);
    }
  });

  it('has up to four both ways in a row below, and more of them on both sides of the lower half', () => {
    const places = (n: number) => web(peers(n, 2, 1, 'both')).nodes.map((x) => x.place);
    expect(places(4)).toEqual(['below', 'below', 'below', 'below']);
    expect(places(5)).toEqual(['left', 'right', 'left', 'right', 'left']);
  });

  it('puts the most QORT or the most payments first, and biggest', () => {
    const [often, much, asset] = [
      { address: 'often', count: 30, received: 0, sent: 30, qort: { in: 0, out: 7.5 } },
      { address: 'much', count: 2, received: 0, sent: 2, qort: { in: 0, out: 900 } },
      { address: 'asset', count: 5, received: 0, sent: 5, qort: { in: 0, out: 0 } },
    ];
    const by = (order: 'qort' | 'payments') => webOf({ peers: [often, asset, much], peerTotals: { in: 0, out: 3, both: 0 } }, order).nodes;
    expect(by('qort').map((n) => n.address)).toEqual(['much', 'often', 'asset']);
    expect(by('qort').map((n) => n.size)).toEqual([56, 34, 32]);
    expect(by('payments').map((n) => n.address)).toEqual(['often', 'asset', 'much']);
    expect(by('payments')[0]!.size).toBe(56);
  });
});
