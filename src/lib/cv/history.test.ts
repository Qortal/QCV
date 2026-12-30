import { describe, expect, it } from 'vitest';
import { HistoryCounter, isWhole, monthIndex, monthStart, type RawTx } from './history';

const ME = 'QMe1111111111111111111111111111111';
const ADA = 'QAda111111111111111111111111111111';
const BEN = 'QBen111111111111111111111111111111';
const day = (d: number) => Date.UTC(2024, 0, d, 12);
let n = 0;
const tx = (type: string, at: number, rest: RawTx = {}): RawTx => ({
  signature: `s${n++}`,
  type,
  timestamp: at,
  creatorAddress: ME,
  approvalStatus: 'NOT_REQUIRED',
  ...rest,
});
const read = (...pages: RawTx[][]) => {
  const c = new HistoryCounter(ME);
  pages.forEach((p) => c.add(p));
  return c.result();
};

describe('HistoryCounter', () => {
  it('counts what the account did, not what was done to it', () => {
    const h = read([
      tx('ARBITRARY', day(1)),
      tx('ARBITRARY', day(1)),
      tx('PAYMENT', day(2), { recipient: ADA, amount: '1.50000000' }),
      tx('PAYMENT', day(3), { creatorAddress: ADA, recipient: ME, amount: '0.10000000' }),
      tx('GROUP_INVITE', day(4), { creatorAddress: BEN }),
    ]);
    expect(h.made).toBe(3);
    expect(h.families).toEqual({ publishing: 2, payments: 1 });
    expect(h.activeDays).toBe(2);
    expect(h.lastActive).toBe(day(2));
    expect(h.months.get(monthIndex(day(1)))).toBe(3);
    expect(h.peers).toEqual([{ address: ADA, count: 2, received: 1, sent: 1, qort: { in: 0.1, out: 1.5 } }]);
    expect(h.peerTotals).toEqual({ in: 0, out: 0, both: 1 });
  });

  it('counts a transaction once when pages overlap', () => {
    const a = tx('ARBITRARY', day(1));
    const b = tx('ARBITRARY', day(2));
    expect(read([a, b], [b]).made).toBe(2);
  });

  it('leaves trade contracts and itself out of the connections', () => {
    const h = read([
      tx('PAYMENT', day(1), { recipient: 'AContract111111111111111111111111' }),
      tx('PAYMENT', day(1), { recipient: ME }),
      tx('MULTI_PAYMENT', day(2), {
        payments: [
          { recipient: ADA, amount: '0.10000000' },
          { recipient: ADA, amount: '0.20000000' },
          { recipient: BEN, amount: '4' },
        ],
      }),
    ]);
    expect(h.peers).toEqual([
      { address: ADA, count: 1, received: 0, sent: 1, qort: { in: 0, out: 0.3 } },
      { address: BEN, count: 1, received: 0, sent: 1, qort: { in: 0, out: 4 } },
    ]);
    expect(h.peerTotals).toEqual({ in: 0, out: 2, both: 0 });
  });

  it('adds up only QORT that moved: no Q-Asset, and nothing a group refused', () => {
    const from = { creatorAddress: ADA, recipient: ME };
    const h = read([
      tx('PAYMENT', day(1), { ...from, amount: '7.00000001' }),
      tx('TRANSFER_ASSET', day(2), { ...from, amount: '500', assetId: 95 }),
      tx('TRANSFER_ASSET', day(2), { ...from, amount: '2', assetId: 0 }),
      tx('PAYMENT', day(3), { ...from, amount: '1000', approvalStatus: 'REJECTED' }),
      // Only the part of a payment to many that was for it.
      tx('MULTI_PAYMENT', day(4), { creatorAddress: ADA, payments: [{ recipient: ME, amount: '1' }, { recipient: BEN, amount: '50' }] }),
    ]);
    expect(h.peers).toEqual([{ address: ADA, count: 5, received: 5, sent: 0, qort: { in: 10.00000001, out: 0 } }]);
    expect(isWhole(h)).toBe(true);
  });

  it('keeps the oldest transaction, whoever made it', () => {
    expect(read([tx('ARBITRARY', day(9)), tx('PAYMENT', day(2), { creatorAddress: ADA, recipient: ME })]).oldest).toBe(day(2));
  });

  it('dates becoming a Minter Admin by the last approved time', () => {
    const add = (at: number, rest: RawTx = {}) =>
      tx('ADD_GROUP_ADMIN', at, { creatorAddress: ADA, groupId: 694, member: ME, approvalStatus: 'APPROVED', ...rest });
    expect(read([add(day(9), { approvalStatus: 'EXPIRED' }), add(day(5)), add(day(2))]).minterAdminAt).toBe(day(5));
    expect(read([add(day(5), { groupId: 1 }), add(day(5), { member: BEN })]).minterAdminAt).toBeNull();
  });

  it('notes names and the groups it started', () => {
    const h = read([
      tx('REGISTER_NAME', day(1), { name: 'ada' }),
      tx('UPDATE_NAME', day(2), { name: 'ada', newName: 'ada2' }),
      tx('BUY_NAME', day(3), { name: 'shop' }),
      tx('CREATE_GROUP', day(4), { groupName: 'Readers' }),
      tx('ISSUE_ASSET', day(5), { assetId: 96, assetName: 'ADA' }),
      tx('ISSUE_ASSET', day(5), { assetId: 97, assetName: 'BEN', creatorAddress: ADA }),
    ]);
    expect(h.names.map((x) => `${x.how} ${x.name}`)).toEqual(['registered ada', 'renamed ada2', 'bought shop']);
    expect(h.assetsIssued).toEqual([{ id: 96, name: 'ADA', at: day(5) }]);
    expect(h.groupsStarted).toEqual([{ name: 'Readers', at: day(4) }]);
    expect(h.firstName).toEqual({ name: 'ada', at: day(1), how: 'registered' });
  });

  it('gives no name for one a group refused, or one someone else got', () => {
    const h = read([
      tx('REGISTER_NAME', day(1), { name: 'refused', approvalStatus: 'REJECTED' }),
      tx('BUY_NAME', day(2), { name: 'sold', creatorAddress: ADA, seller: ME }),
    ]);
    expect([h.names, h.firstName]).toEqual([[], null]);
  });
});

it('months go to an index and back', () => {
  expect(monthStart(monthIndex(Date.UTC(2024, 11, 31)))).toBe(Date.UTC(2024, 11, 1));
});
