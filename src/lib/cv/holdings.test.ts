import { expect, it } from 'vitest';
import { assetsOf } from './holdings';

const ME = 'QMe1111111111111111111111111111111';
const all = new Map(
  [
    { assetId: 1, owner: 'Q0', quantity: 0 },
    { assetId: 6, owner: 'Q0', quantity: 1_000_000_00000000 },
    { assetId: 9, owner: ME, quantity: 1_000_00000000 },
    { assetId: 11, owner: 'Q0', quantity: 200_00000000 },
  ].map((a) => [a.assetId, a]),
);
const has = (assetId: number, assetName: string, balance: string) => ({ assetId, assetName, balance });

it('lists its own assets first, then by how much of each it holds', () => {
  const list = assetsOf(
    [
      has(0, 'QORT', '50.00000000'),
      has(1, 'Legacy-QORA', '5.00000000'),
      has(2, 'QORT-from-QORA', '5.00000000'),
      has(6, 'Q-Asset', '1000.00000000'),
      has(9, 'Mine', '10.00000000'),
      has(11, 'Few', '100.00000000'),
      has(12, 'None', '0.00000000'),
    ],
    all,
    ME,
  );
  expect(list.map((a) => [a.name, a.amount, a.share, a.owner])).toEqual([
    ['Mine', 10, 1, true],
    ['Few', 100, 50, false],
    ['Q-Asset', 1000, 0.1, false],
    ['Legacy-QORA', 5, null, false],
  ]);
});

it('keeps an asset with a hidden or missing name readable', () => {
  const names = assetsOf([has(6, 'Q\u202eAsset', '1'), has(7, '\u0000', '1')], new Map(), ME).map((a) => a.name);
  expect(names).toEqual(['QAsset', 'Asset 7']);
});
