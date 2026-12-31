import { expect, it } from 'vitest';
import { peerQort, peerTotal } from './person';

const peer = { address: 'Q', count: 3, received: 1, sent: 2 };

it('says the QORT for each way there was a payment, once it is known', () => {
  expect(peerQort(peer)).toBeNull();
  expect(peerQort({ ...peer, qort: { in: 0, out: 2943.67 } })).toEqual([
    { way: 'received', amount: 'no QORT' },
    { way: 'sent', amount: '2,943.67 QORT' },
  ]);
  expect(peerQort({ ...peer, sent: 0, qort: { in: 0.00000001, out: 0 } })).toEqual([{ way: 'received', amount: '0.00000001 QORT' }]);
});

it('adds both ways up, to the whole QORT once that is enough', () => {
  const total = (a: number, b: number) => peerTotal({ ...peer, qort: { in: a, out: b } });
  expect([total(748, 2943.67), total(1.5, 0.25), total(0, 0)]).toEqual(['3,692 QORT', '1.75 QORT', 'no QORT']);
});
