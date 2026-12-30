import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canNominate } from './minters';
import { cleanAbout, parseRecord, publishPin, publishUnpin, readPin, readPins } from './pins';

// Its own addresses in each test: primary names are kept for the visit.
const A = (tag: string) => `Q${tag}`.padEnd(34, '1');
const record = (address: string, over: object = {}) => ({
  schema: 'qcv-pinned-cv-v1',
  address,
  about: 'I grow tomatoes.',
  pinnedAt: 100,
  updatedAt: 100,
  ...over,
});

/** The node: names' owners' primary names, and what each name published. */
let primary: Record<string, string>;
let published: Record<string, unknown>;
let sent: { name: string; identifier: string; service: string; data64: string }[];

beforeEach(() => {
  primary = {};
  published = {};
  sent = [];
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) => {
      const url = new URL(path, 'http://node');
      const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
      const [, first, second, third] = url.pathname.split('/').map(decodeURIComponent);
      if (first === 'names' && second === 'primary') return json(primary[third!] ? { name: primary[third!] } : {});
      if (url.pathname === '/arbitrary/resources/search') {
        const only = url.searchParams.get('name');
        const names = Object.keys(published).filter((n) => !only || n === only);
        return json(names.map((name) => ({ name, service: 'JSON', identifier: 'qcv-cv' })));
      }
      const body = published[third!];
      return body === undefined || body === 'missing' ? json({ error: 1401 }, 404) : json(body);
    }),
  );
  vi.stubGlobal(
    'qortalRequest',
    vi.fn((request: (typeof sent)[number]) => {
      sent.push(request);
      return Promise.resolve({ signature: 'x' });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const body = (i: number) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(sent[i]!.data64), (c) => c.charCodeAt(0))));

describe('readPins', () => {
  it('lists pins, the newest first', async () => {
    primary = { [A('one')]: 'ada', [A('two')]: 'ben' };
    published = { ada: record(A('one')), ben: record(A('two'), { pinnedAt: 200 }) };
    const { pins, unread } = await readPins();
    expect(pins.map((p) => p.name)).toEqual(['ben', 'ada']);
    expect(unread).toBe(0);
  });

  it('leaves out unpinned ones, other data, and a pin from a name that isn’t the account’s primary name', async () => {
    primary = { [A('three')]: 'cat', [A('four')]: 'dan', [A('five')]: 'eve' };
    published = {
      cat: record(A('three'), { removed: true }),
      dan: { hello: 1 },
      // Sold on: the words are still for the account that wrote them.
      'sold name': record(A('five')),
    };
    expect(await readPins()).toEqual({ pins: [], unread: 0 });
  });

  it('counts the ones the node can’t give yet', async () => {
    published = { fay: 'missing' };
    expect(await readPins()).toEqual({ pins: [], unread: 1 });
  });
});

describe('publishing', () => {
  it('pins under the primary name and shows it before the node lists it', async () => {
    const me = A('six');
    primary = { [me]: 'gus' };
    await publishPin('gus', me, '  Hi, I’m Gus 🌱\n\n\n\nI fix bikes. ', null);
    expect(sent[0]).toMatchObject({ action: 'PUBLISH_QDN_RESOURCE', name: 'gus', service: 'JSON', identifier: 'qcv-cv' });
    expect(body(0)).toMatchObject({ schema: 'qcv-pinned-cv-v1', address: me, about: 'Hi, I’m Gus 🌱\n\nI fix bikes.' });
    expect((await readPins()).pins).toMatchObject([{ name: 'gus', address: me }]);
  });

  it('keeps the first pinned date through an edit, and is gone once unpinned', async () => {
    const me = A('seven');
    primary = { [me]: 'hal' };
    published = { hal: record(me) };
    const before = await readPin(me);
    const after = await publishPin('hal', me, 'New words', before);
    expect(after).toMatchObject({ about: 'New words', pinnedAt: 100 });
    expect((await readPin(me))?.about).toBe('New words');
    await publishUnpin('hal', me);
    expect(body(1)).toMatchObject({ removed: true, about: '' });
    expect(await readPin(me)).toBeNull();
    expect((await readPins()).pins).toEqual([]);
  });

  it('keeps nothing when Hub says no', async () => {
    vi.stubGlobal('qortalRequest', () => Promise.reject(new Error('User declined request')));
    const me = A('eight');
    primary = { [me]: 'ida' };
    await expect(publishPin('ida', me, 'x', null)).rejects.toThrow('declined');
    expect(await readPin(me)).toBeNull();
  });
});

it('reads only its own records, and never trusts their shape', () => {
  expect([null, 'x', {}, { schema: 'other', address: 'Q' }, { schema: 'qcv-pinned-cv-v1' }].map(parseRecord)).toEqual(
    Array(5).fill(null),
  );
  expect(parseRecord(record('Q1', { about: 5, pinnedAt: 'soon', removed: 'yes' }))).toMatchObject({
    about: '',
    pinnedAt: 0,
    removed: false,
  });
});

it('takes hidden characters out of a text and keeps it to its length', () => {
  expect(cleanAbout('a\u202eb\u0007c\r\nd')).toBe('a b c\nd');
  expect(cleanAbout('x'.repeat(5_000))).toHaveLength(1_000);
});

it('lets Minter Admins, and minters from level 5, nominate', () => {
  const v = (level: number, minter: boolean, minterAdmin = false) => canNominate({ address: 'Q', level, minter, minterAdmin });
  expect([v(5, true), v(9, true), v(1, true, true)]).toEqual([true, true, true]);
  // A level outside the group isn't enough.
  expect([v(4, true), v(7, false), canNominate(null)]).toEqual([false, false, false]);
});
