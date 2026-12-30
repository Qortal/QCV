import { expect, it } from 'vitest';
import { cleanLinks, cleanUrl, linkFacts, LINKS_MAX } from './links';

it.each([
  ['qortal://APP/Q-Tube/channel/ada', 'qortal://APP/Q-Tube/channel/ada'],
  ['QORTAL://WEBSITE/Ada Lane', 'qortal://WEBSITE/Ada Lane'],
  ['example.org', 'https://example.org/'],
  [' http://example.org/a?b=1 ', 'http://example.org/a?b=1'],
  ['example.org:8080/a', 'https://example.org:8080/a'],
])('keeps %s', (typed, kept) => expect(cleanUrl(typed)).toBe(kept));

it.each([
  ['', 'nothing'],
  ['javascript:alert(1)', 'a script'],
  ['data:text/html,x', 'a page in a link'],
  ['file:///etc/hosts', 'a file'],
  ['hello', 'a word'],
  ['two words.org', 'words'],
  ['qortal://', 'an empty Qortal link'],
  ['https://known.example@other.example/', 'a link that reads as another site'],
  ['https://example.org/\u202egnp', 'text that runs backwards'],
  [`https://example.org/${'x'.repeat(300)}`, 'a very long one'],
])('refuses %s (%s)', (typed) => expect(cleanUrl(typed)).toBeNull());

it('says where a link goes, and whose avatar stands for it', () => {
  expect(linkFacts('qortal://APP/Q-Tube/channel/Ada%20Lane')).toEqual({
    kind: 'qortal',
    place: 'Q-Tube/channel/Ada Lane',
    name: 'Q-Tube',
  });
  expect(linkFacts('qortal://WEBSITE/Ada')).toEqual({ kind: 'qortal', place: 'Website Ada', name: 'Ada' });
  expect(linkFacts('https://www.example.org/a/')).toEqual({ kind: 'web', place: 'example.org/a', name: '' });
});

it('reads published links without trusting them', () => {
  expect(cleanLinks('x')).toEqual([]);
  expect(cleanLinks([null, 5, { url: 7 }, { url: 'javascript:x' }, { title: 9, url: 'a.org' }, { title: 'again', url: 'https://a.org' }])).toEqual([
    { title: '', url: 'https://a.org/' },
  ]);
  expect(cleanLinks([{ title: ` a\u202e\n b${'c'.repeat(90)}`, url: 'a.org' }])[0]!.title).toMatch(/^a bc{57}$/);
  expect(cleanLinks(Array.from({ length: 20 }, (_, i) => ({ title: '', url: `a${i}.org` })))).toHaveLength(LINKS_MAX);
});
