import { expect, it } from 'vitest';
import type { NameEvent } from './history';
import { ownedNames } from './owned';

const event = (name: string, at: number, how: NameEvent['how'] = 'registered'): NameEvent => ({ name, at, how });

it('puts the primary name first, then the others as they were got', () => {
  const events = [event('shop', 50, 'bought'), event('ada', 10), event('ada2', 20, 'renamed'), event('shop', 30, 'bought')];
  expect(ownedNames(['gift', 'shop', 'new', 'ada2'], events, 'shop')).toEqual([
    { name: 'shop', at: 50, how: 'bought', works: 0 },
    { name: 'ada2', at: 20, how: 'renamed', works: 0 },
    { name: 'gift', at: null, how: null, works: 0 },
    { name: 'new', at: null, how: null, works: 0 },
  ]);
  expect(ownedNames([], events, '')).toEqual([]);
});

it('goes by how much is published under each name, once that is counted', () => {
  const events = [event('ada', 10), event('ada2', 20), event('ada3', 30), event('ada4', 40)];
  const works = new Map([['ada', 1], ['ada3', 700], ['ada4', 5], ['sold', 9_000]]);
  expect(ownedNames(['ada', 'ada2', 'ada3', 'ada4'], events, 'ada', works).map((n) => [n.name, n.works])).toEqual([
    ['ada', 1],
    ['ada3', 700],
    ['ada4', 5],
    ['ada2', 0],
  ]);
});
