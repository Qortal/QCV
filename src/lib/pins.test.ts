import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canNominate, seesQort } from './minters';
import type { Snapshot } from './cv/snapshot';
import { imageSrc, pictureOf } from './images';
import { cleanAbout, parseRecord, publishPin, publishUnpin, readPin, readPins, recordOf, type PinContent } from './pins';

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

const content = (about: string, more: Partial<PinContent> = {}): PinContent => ({ about, links: [], pictures: [], experience: null, saved: null, ...more });

/** The node: names' owners' primary names, and what each name published. */
let primary: Record<string, string>;
let published: Record<string, unknown>;
type Sent = { action?: string; name: string; identifier: string; service: string; data64: string; resources?: Sent[] };
let sent: Sent[];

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
    await publishPin('gus', me, content('  Hi, I’m Gus 🌱\n\n\n\nI fix bikes. '), null);
    expect(sent[0]).toMatchObject({ action: 'PUBLISH_QDN_RESOURCE', name: 'gus', service: 'JSON', identifier: 'qcv-cv' });
    expect(body(0)).toMatchObject({ schema: 'qcv-pinned-cv-v1', address: me, about: 'Hi, I’m Gus 🌱\n\nI fix bikes.' });
    expect((await readPins()).pins).toMatchObject([{ name: 'gus', address: me }]);
  });

  it('keeps the first pinned date through an edit, and is gone once unpinned', async () => {
    const me = A('seven');
    primary = { [me]: 'hal' };
    published = { hal: record(me) };
    const before = await readPin(me);
    const after = await publishPin('hal', me, content('New words'), before);
    expect(after).toMatchObject({ about: 'New words', pinnedAt: 100 });
    expect((await readPin(me))?.about).toBe('New words');
    await publishUnpin('hal', me);
    expect(body(1)).toMatchObject({ removed: true, about: '' });
    expect(await readPin(me)).toBeNull();
    expect((await readPins()).pins).toEqual([]);
  });

  it('publishes new pictures and the pin in one go, and shows them at once', async () => {
    const me = A('nine');
    primary = { [me]: 'joy' };
    const pictures = [
      { slot: 1, at: 50, text: 'My  workshop' },
      { slot: 3, at: 1, text: '' },
    ];
    const pin = await publishPin(
      'joy',
      me,
      content('Hi', { pictures, links: [{ title: 'Shop', url: 'example.org' }] }),
      null,
      [{ slot: 3, dataUrl: 'data:image/webp;base64,QUJD' }],
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]!.resources!.map((r) => `${r.service} ${r.identifier}`)).toEqual(['IMAGE qcv-picture-3', 'JSON qcv-cv']);
    expect(sent[0]!.resources![0]!.data64).toBe('QUJD');
    expect(pin.links).toEqual([{ title: 'Shop', url: 'https://example.org/' }]);
    // The one that was there keeps its date, so nobody loads it again.
    expect(pin.pictures[0]).toEqual({ slot: 1, at: 50, text: 'My workshop' });
    expect(pin.pictures[1]!.at).toBe(pin.updatedAt);
    expect(imageSrc(pictureOf('joy', 3, pin.updatedAt))).toBe('data:image/webp;base64,QUJD');
    expect((await readPin(me))?.pictures).toHaveLength(2);
  });

  it('keeps nothing when Hub says no', async () => {
    vi.stubGlobal('qortalRequest', () => Promise.reject(new Error('User declined request')));
    const me = A('eight');
    primary = { [me]: 'ida' };
    await expect(publishPin('ida', me, content('x'), null)).rejects.toThrow('declined');
    expect(await readPin(me)).toBeNull();
  });
});

it('reads a pin from before there were pictures, links and saved copies', () => {
  expect(parseRecord(record('Q1'))).toMatchObject({ about: 'I grow tomatoes.', links: [], pictures: [], saved: null });
});

it('fits a record in what a node takes, whoever it is for', () => {
  const many = <T>(n: number, of: (i: number) => T) => Array.from({ length: n }, (_, i) => of(i));
  const saved: Snapshot = {
    at: 1_798_000_000_000,
    firstSeen: 1_598_000_000_000,
    capped: true,
    history: {
      made: 20_000,
      families: { publishing: 19_000, payments: 1_000 },
      months: new Map(many(80, (i) => [24_240 + i, 12_345])),
      activeDays: 2_000,
      lastActive: 1_798_000_000_000,
      oldest: 1_598_000_000_000,
      peers: many(900, (i) => ({ address: A(`peer${'abcdefghij'[i % 10]}${'klmnopqrst'[Math.floor(i / 10) % 10]}`), count: 9, received: i % 3, sent: (i + 1) % 3 })),
      peerTotals: { in: 300, out: 300, both: 300 },
      names: many(400, (i) => ({ name: `${'漢'.repeat(20)}${i}`, at: 1_798_000_000_000, how: 'registered' })),
      firstName: { name: 'ada', at: 1_598_000_000_000, how: 'registered' },
      groupsStarted: many(200, (i) => ({ name: '🌱'.repeat(20), at: i + 1 })),
      assetsIssued: many(60, (i) => ({ id: i + 1, name: '漢'.repeat(20), at: i + 1 })),
      minterAdminAt: null,
    },
    work: { sites: many(300, (i) => ({ kind: 'Q-App', name: `${'ü'.repeat(35)}${i}`, since: 1_798_000_000_000, latest: 1_798_000_000_000 })), apps: [], byName: new Map(many(400, (i) => [`${'漢'.repeat(20)}${i}`, 400 - i])), total: 300 },
  };
  const links = many(6, (i) => ({ title: '漢'.repeat(60), url: `https://example.org/${i}${'x'.repeat(270)}` }));
  const experience = many(15, (i) => ({ key: `app:${'ü'.repeat(35)}${i * 20}`, note: '漢'.repeat(100) }));
  const body = recordOf('ada', A('ten'), content('漢'.repeat(1_000), { links, experience, saved }), { pinnedAt: 1, updatedAt: 1 }, {
    groups: null,
    names: saved.history.names.map((n) => n.name),
  });
  expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThanOrEqual(25_000);
  const read = parseRecord(JSON.parse(JSON.stringify(body)))!;
  expect(read.about).toHaveLength(1_000);
  expect(read.saved?.work.total).toBe(300);
  // What it chose is there, with the sites it names.
  expect(read.experience).toEqual(experience);
  const names = new Set(read.saved?.work.sites.map((s) => `app:${s.name}`));
  expect(experience.every((c) => names.has(c.key))).toBe(true);
  expect(read.saved?.history.firstName?.name).toBe('ada');
  expect(read.saved?.history.peerTotals).toEqual({ in: 300, out: 300, both: 300 });
});

it('publishes what the owner chose for the experience, and nothing when that is up to QCV', () => {
  const of = (experience: PinContent['experience']) =>
    JSON.parse(JSON.stringify(recordOf('ada', A('ten'), content('', { experience }), { pinnedAt: 1, updatedAt: 1 }, { groups: null, names: null })));
  const chosen = [{ key: 'first', note: '' }, { key: 'app:Q-Ada', note: 'My  first\napp' }];
  expect(of(chosen).experience).toEqual([{ key: 'first' }, { key: 'app:Q-Ada', note: 'My first app' }]);
  expect(parseRecord(of(chosen))?.experience?.[1]).toEqual({ key: 'app:Q-Ada', note: 'My first app' });
  expect(of(null)).not.toHaveProperty('experience');
  expect(of([])).not.toHaveProperty('experience');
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

it('shows a CV’s QORT only to MINTER members from level 5', () => {
  const v = (level: number, minter: boolean, minterAdmin = false) => seesQort({ address: 'Q', level, minter, minterAdmin });
  expect([v(5, true), v(8, true, true)]).toEqual([true, true]);
  expect([v(4, true), v(4, true, true), v(9, false), seesQort(null)]).toEqual([false, false, false, false]);
});
