import { afterEach, expect, it, vi } from 'vitest';
import { peerCount } from './history';
import { readPeers } from './load';

const ME = `Q${'m'.repeat(33)}`;
const person = (i: number) => `Q${String(i).padStart(33, 'x')}`;

afterEach(() => {
  vi.unstubAllGlobals();
});

it('reads every payment there ever was, page by page, and nothing else', async () => {
  // 5,003 payments to 100 accounts; the oldest one is from an account that paid once.
  const all = Array.from({ length: 5_003 }, (_, i) => ({
    signature: `s${i}`,
    type: 'PAYMENT',
    timestamp: 10_000 - i,
    creatorAddress: i === 5_002 ? person(999) : ME,
    recipient: i === 5_002 ? ME : person(i % 100),
  }));
  const asked: URL[] = [];
  vi.stubGlobal('fetch', (path: string) => {
    const url = new URL(path, 'http://node.test');
    asked.push(url);
    const [from, limit] = [Number(url.searchParams.get('offset')), Number(url.searchParams.get('limit'))];
    return Promise.resolve(new Response(JSON.stringify(all.slice(from, from + limit))));
  });

  const read = await readPeers(ME, new AbortController().signal);
  expect(asked).toHaveLength(2);
  expect(asked.every((u) => u.searchParams.get('address') === ME)).toBe(true);
  expect(asked[0]!.searchParams.getAll('txType')).toEqual(['PAYMENT', 'MULTI_PAYMENT', 'TRANSFER_ASSET']);
  expect(read.peers).toHaveLength(101);
  expect(read.peerTotals).toEqual({ in: 1, out: 100, both: 0 });
  expect(peerCount(read)).toBe(101);
});
