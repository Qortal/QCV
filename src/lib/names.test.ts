import { expect, it } from 'vitest';
import { rankNames } from './names';

it('suggests the exact name first, then short ones, one for each account', () => {
  const hits = [
    { name: 'ada archive', owner: 'Q1' },
    { name: 'adamant', owner: 'Q2' },
    { name: 'Ada', owner: 'Q3' },
    { name: 'ada b', owner: 'Q3' },
    { name: 'adam', owner: 'Q4' },
  ];
  expect(rankNames(hits, ' ada ', 3).map((h) => h.name)).toEqual(['Ada', 'adam', 'adamant']);
});
