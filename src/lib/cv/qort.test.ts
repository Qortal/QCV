import { describe, expect, it } from 'vitest';
import type { RawTx } from './history';
import { atomic, orderMoved, QortLedger, toQort, type AssetOrder } from './qort';

const ME = 'QMe1111111111111111111111111111111';
const ADA = 'QAda111111111111111111111111111111';
const mine = (type: string, rest: RawTx = {}): RawTx => ({ type, creatorAddress: ME, fee: '0.01000000', signature: type, ...rest });
const theirs = (type: string, rest: RawTx = {}): RawTx => ({ ...mine(type, rest), creatorAddress: ADA });
const moved = (...txs: RawTx[]) => {
  const ledger = new QortLedger(ME);
  txs.forEach((tx) => ledger.add(tx, true));
  return toQort(ledger.moved);
};

it('reads amounts exactly', () => {
  expect(atomic('10713.72011026')).toBe(1_071_372_011_026n);
  expect(atomic(10713.72011026)).toBe(1_071_372_011_026n);
  expect(atomic('0.00000001')).toBe(1n);
  expect(atomic('-1.5')).toBe(-150_000_000n);
  expect([undefined, null, '', 'lots', '1.123456789', {}].map(atomic)).toEqual(Array(6).fill(0n));
});

describe('QortLedger', () => {
  it('takes payments both ways, and its own fees only', () => {
    expect(moved(mine('PAYMENT', { recipient: ADA, amount: '5.00000000' }))).toBe(-5.01);
    expect(moved(theirs('PAYMENT', { recipient: ME, amount: '5.00000000' }))).toBe(5);
    expect(moved(mine('PAYMENT', { recipient: ME, amount: '5.00000000' }))).toBe(-0.01);
    expect(moved(mine('ARBITRARY'), theirs('GROUP_INVITE'))).toBe(-0.01);
  });

  it('counts QORT, not other assets', () => {
    expect(moved(theirs('TRANSFER_ASSET', { recipient: ME, amount: '9.00000000', assetId: 6 }))).toBe(0);
    expect(moved(theirs('TRANSFER_ASSET', { recipient: ME, amount: '9.00000000', assetId: 0 }))).toBe(9);
    const payments = [
      { recipient: ADA, amount: '1.00000000', assetId: 0 },
      { recipient: ADA, amount: '2.00000000', assetId: 6 },
    ];
    expect(moved(mine('MULTI_PAYMENT', { payments }))).toBe(-1.01);
  });

  it('follows names and trade contracts', () => {
    expect(moved(mine('BUY_NAME', { seller: ADA, amount: '3.00000000' }))).toBe(-3.01);
    expect(moved(theirs('BUY_NAME', { seller: ME, amount: '3.00000000' }))).toBe(3);
    expect(moved(mine('DEPLOY_AT', { amount: '10.00000000' }), theirs('AT', { recipient: ME, amount: '10.00000000' }))).toBe(-0.01);
    expect(moved({ type: 'GENESIS', recipient: ME, amount: '7.00000000', creatorAddress: ADA })).toBe(7);
  });

  it('moves nothing but the fee when a group didn’t approve it', () => {
    const ledger = new QortLedger(ME);
    ledger.add(mine('PAYMENT', { recipient: ADA, amount: '5.00000000' }), false);
    expect(toQort(ledger.moved)).toBe(-0.01);
  });

  it('notes the orders to look up, and reward shares', () => {
    const ledger = new QortLedger(ME);
    ledger.add(mine('CREATE_ASSET_ORDER', { signature: 'a', haveAssetId: 0, wantAssetId: 6 }), true);
    ledger.add(mine('CREATE_ASSET_ORDER', { signature: 'b', haveAssetId: 7, wantAssetId: 6 }), true);
    ledger.add(theirs('CREATE_ASSET_ORDER', { signature: 'c', haveAssetId: 0, wantAssetId: 6 }), true);
    expect(ledger.orders).toEqual(['a']);
    expect(ledger.shared).toBe(false);
    ledger.add(theirs('REWARD_SHARE'), true);
    expect(ledger.shared).toBe(true);
  });
});

describe('orderMoved', () => {
  const order = (over: Partial<AssetOrder>): AssetOrder => ({
    haveAssetId: 0,
    wantAssetId: 6,
    amount: '10.00000000',
    price: '2.00000000',
    fulfilled: '0.00000000',
    isClosed: false,
    isFulfilled: false,
    amountAssetId: 6,
    ...over,
  });

  it('takes what an order selling QORT costs, and gives back what is left when it is cancelled', () => {
    expect(toQort(orderMoved('me', order({}), []))).toBe(-20);
    expect(toQort(orderMoved('me', order({ isClosed: true, fulfilled: '4.00000000' }), []))).toBe(-8);
    const trade = { initiatingOrderId: 'me', targetAmount: '10.00000000', initiatorAmount: '15.00000000', initiatorSaving: '5.00000000' };
    expect(toQort(orderMoved('me', order({ isClosed: true, isFulfilled: true, fulfilled: '10.00000000' }), [trade]))).toBe(-15);
  });

  it('adds what each trade of an order buying QORT paid', () => {
    const buying = order({ haveAssetId: 6, wantAssetId: 0, amountAssetId: 6 });
    const trades = [
      { initiatingOrderId: 'me', targetAmount: '3.00000000', initiatorAmount: '1.00000000' },
      { initiatingOrderId: 'other', targetAmount: '1.00000000', initiatorAmount: '4.00000000' },
    ];
    expect(toQort(orderMoved('me', buying, trades))).toBe(7);
  });
});
