import { expect, it } from 'vitest';
import type { NameEvent } from './history';
import { ownedNames } from './owned';

const event = (name: string, at: number, how: NameEvent['how'] = 'registered'): NameEvent => ({ name, at, how });

it('puts the primary name first, then the others as they were got', () => {
  const events = [event('shop', 50, 'bought'), event('ada', 10), event('ada2', 20, 'renamed'), event('shop', 30, 'bought')];
  expect(ownedNames(['gift', 'shop', 'new', 'ada2'], events, 'shop')).toEqual([
    { name: 'shop', at: 50, how: 'bought' },
    { name: 'ada2', at: 20, how: 'renamed' },
    { name: 'gift', at: null, how: null },
    { name: 'new', at: null, how: null },
  ]);
  expect(ownedNames([], events, '')).toEqual([]);
});
