import { describe, expect, it } from 'vitest';
import { nameQueries, ownResources } from './load';
import { appHome, appOf, isTestName, itemsOf, newestFirst, workLink, workOf } from './work';
import type { History } from './history';

const app = (service: string, id: string) => appOf(service, id)?.app ?? null;

describe('appOf', () => {
  it.each([
    ['VIDEO', 'qtube_vid_a-walk_Ab12', 'Q-Tube'],
    ['PLAYLIST', 'qtube_playlist_walks_Ab12_metadata', 'Q-Tube playlists'],
    ['BLOG_POST', 'q-blog-Garden-post-First-Ab12', 'Q-Blog'],
    ['DOCUMENT', 'MhNiRYdzkaP9dz-kX47dT-abc-def', 'Torq'],
    ['DOCUMENT', '7l1NGsWiY0SgPb-FJVWQM-abc', 'SubWire'],
    ['FILE', 'qshare_file_map_Ab12', 'Q-Share'],
    ['FILE', 'my-notes', 'Files'],
    ['AUDIO', 'enjoymusic_song_dawn_Ab12', 'Q-Music'],
    ['PODCAST', 'qpodcasts-episode-1771-ab', 'Q-Podcasts'],
    ['STORE', 'q-store-general-tea', 'Q-Shop'],
    ['DOCUMENT', 'q-fund_crowdfund_well_Ab12', 'Q-Fund'],
  ])('%s %s is %s', (service, id, name) => expect(app(service, id)).toBe(name));

  it.each([
    ['DOCUMENT', 'Ab12_metadata'],
    ['BLOG_COMMENT', 'qtube_vid_x_cm_1'],
    ['BLOG_POST', 'comment-board-card-1'],
    ['FILE_PRIVATE', 'secret'],
    ['MAIL_PRIVATE', 'qortal_qmail_x'],
    ['THUMBNAIL', 'qortal_avatar'],
    ['PODCAST', 'qpodcasts-feedback-177'],
    ['STORE', 'test-q-store-general-x'],
    ['DOCUMENT', 'q-store-order-1'],
    ['JSON', 'qcv-cv'],
    ['FILE', ''],
  ])('%s %s is no work of its own', (service, id) => expect(app(service, id)).toBeNull());
});

describe('workOf', () => {
  it('counts work by app, sites first, once each', () => {
    const w = workOf([
      { name: 'ada', service: 'VIDEO', identifier: 'qtube_vid_a', created: 20, updated: 90 },
      { name: 'ada', service: 'VIDEO', identifier: 'qtube_vid_b', created: 10 },
      { name: 'ada', service: 'VIDEO', identifier: 'qtube_vid_b', created: 10 },
      { name: 'ada', service: 'VIDEO', identifier: 'qtube_vid_gone', size: 32, created: 5 },
      { name: 'Ada Shop', service: 'WEBSITE', created: 5 },
      { name: 'Q-Ada', service: 'APP', created: 7 },
      { name: 'Q-Ada-TEST', service: 'APP', created: 7 },
    ]);
    expect(w.sites.map((s) => `${s.kind} ${s.name}`)).toEqual(['Q-App Q-Ada', 'website Ada Shop']);
    expect([...w.byName]).toEqual([['ada', 2], ['Ada Shop', 1], ['Q-Ada', 1], ['Q-Ada-TEST', 1]]);
    expect(w.apps).toMatchObject([{ app: 'Q-Tube', count: 2, since: 10, latest: 90 }]);
    expect(w.total).toBe(4);
  });

  it('dates a site by its last update, and lists all of it with the newest first', () => {
    const w = workOf([
      { name: 'Q-Ada', service: 'APP', created: 7, updated: 60 },
      { name: 'Q-New', service: 'APP', created: 50 },
      { name: 'Ada Shop', service: 'WEBSITE', created: 5 },
      { name: 'ada', service: 'VIDEO', identifier: 'qtube_vid_a', created: 20, updated: 55 },
    ]);
    expect(w.sites[0]).toMatchObject({ name: 'Q-Ada', since: 7, latest: 60 });
    expect(newestFirst(w).map((x) => ('kind' in x ? x.name : x.app))).toEqual(['Q-Ada', 'Q-Tube', 'Q-New', 'Ada Shop']);
  });

  it('opens the page of the name that published the most', () => {
    const video = (name: string, id: string) => ({ name, service: 'VIDEO', identifier: `qtube_${id}`, created: 1 });
    const w = workOf([video('ada', 'a'), video('Ada & Co', 'b'), video('Ada & Co', 'c')]);
    expect(w.apps[0]).toMatchObject({ count: 3, name: 'Ada & Co' });
    expect(workLink(w.apps[0]!)).toBe('qortal://APP/Q-Tube/channel/Ada%20%26%20Co');
  });
});

describe('links into other apps', () => {
  it.each([
    ['Q-Tube playlists', 'qortal://APP/Q-Tube/channel/ada/playlists'],
    ['Torq', 'qortal://APP/Torq/user/ada'],
    ['Q-Blog', 'qortal://APP/Q-Blog/ada'],
    ['SubWire', 'qortal://APP/SubWire/author/ada'],
    ['Q-Share', 'qortal://APP/Q-Share/channel/ada'],
    ['Q-Music', 'qortal://APP/Q-Music/publishers/ada'],
    // No page for a person: QCV lists what they made.
    ['Q-Shop', null],
    ['Files', null],
    ['Unknown', null],
  ])('%s', (app, link) => expect(workLink({ app, name: 'ada' })).toBe(link));

  it('lists the pieces of an app without one, the newest first, each opening its own page', () => {
    const items = itemsOf(
      [
        { name: 'ada', service: 'STORE', identifier: 'q-store-general-tea', created: 1, metadata: { title: 'Tea & more' } },
        { name: 'ada', service: 'STORE', identifier: 'q-store-general-jam', created: 5 },
        { name: 'ada', service: 'STORE', identifier: 'q-store-general-gone', created: 9, size: 32 },
        { name: 'ada', service: 'STORE', identifier: 'q-store-general-old', created: 8, size: 224, metadata: { title: 'TOMBSTONE' } },
        { name: 'ada', service: 'FILE', identifier: 'notes', created: 7 },
      ],
      'Q-Shop',
    );
    expect(items.map((i) => [i.title, i.link])).toEqual([
      ['q-store-general-jam', 'qortal://APP/Q-Shop/ada/q-store-general-jam'],
      ['Tea & more', 'qortal://APP/Q-Shop/ada/q-store-general-tea'],
    ]);
    expect([appHome('Q-Podcasts'), appHome('Files')]).toEqual(['qortal://APP/Q-Podcasts', null]);
  });
});

it('tells a test name from one with "test" in it', () => {
  expect(['Q-Trade-TESTING', 'test', 'App test2'].every(isTestName)).toBe(true);
  expect(['Contest', 'Latest News', 'Testimony'].some(isTestName)).toBe(false);
});

it('leaves out what a bought name’s last owner published', () => {
  const history = {
    names: [
      { name: 'shop', at: 50, how: 'bought' },
      { name: 'back', at: 1, how: 'registered' },
      { name: 'back', at: 50, how: 'bought' },
    ],
  } as unknown as History;
  const kept = ownResources(
    [
      { name: 'shop', identifier: 'old', created: 10 },
      { name: 'shop', identifier: 'new', created: 60 },
      { name: 'back', identifier: 'mine', created: 10 },
      { name: 'ada', identifier: 'x', created: 10 },
    ],
    history,
  );
  expect(kept.map((r) => r.identifier)).toEqual(['new', 'mine', 'x']);
});

it('asks for many names at once, in as few searches as fit', () => {
  expect(nameQueries(['ada', 'b & c', 'dan'])).toEqual(['name=ada&name=b%20%26%20c&name=dan']);
  expect(nameQueries(['ada', 'ben', 'cat'], 20)).toEqual(['name=ada&name=ben', 'name=cat']);
  expect(nameQueries([])).toEqual([]);
});
