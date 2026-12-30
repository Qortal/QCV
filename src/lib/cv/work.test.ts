import { describe, expect, it } from 'vitest';
import { nameQueries, ownResources } from './load';
import { appOf, isTestName, workCount, workOf } from './work';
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
    expect(w.apps).toMatchObject([{ app: 'Q-Tube', count: 2, since: 10, latest: 90 }]);
    expect(workCount(w)).toBe(4);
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
