import { expect, it } from 'vitest';
import { peerQort } from './person';

const peer = { address: 'Q', count: 3, received: 1, sent: 2 };

it('says the QORT for each way there was a payment, once it is known', () => {
  expect(peerQort(peer)).toBeNull();
  expect(peerQort({ ...peer, qort: { in: 0, out: 2943.67 } })).toEqual([
    { way: 'received', amount: 'no QORT' },
    { way: 'sent', amount: '2,943.67 QORT' },
  ]);
  expect(peerQort({ ...peer, sent: 0, qort: { in: 0.00000001, out: 0 } })).toEqual([{ way: 'received', amount: '0.00000001 QORT' }]);
});
