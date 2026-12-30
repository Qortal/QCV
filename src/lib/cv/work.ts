/**
 * What an account has published on QDN, sorted into the Q-App it was made
 * with. A resource says only its service and identifier, so each app is told
 * by how it names things. Only finished, public work counts: private mail,
 * settings, indexes, thumbnails, comments and likes are left out.
 */

export type Resource = {
  name?: string;
  service?: string;
  identifier?: string | null;
  size?: number;
  created?: number;
  updated?: number;
  metadata?: { title?: string };
};

/** What Q-Apps publish over a resource to delete it takes this many bytes. */
const DELETED_SIZE = 32;
/** Q-Assets gives what it deletes this title instead. Only a search that asks for titles shows it. */
const DELETED_TITLE = 'TOMBSTONE';

export type AppWork = {
  app: string;
  /** Where it was published, in words: "Q-Tube", or QDN itself for plain files. */
  on: string;
  /** The registered name whose avatar is the app's logo. */
  logo: string | null;
  one: string;
  many: string;
  count: number;
  /** When the first and the newest were published. */
  since: number;
  latest: number;
  /** The name that published the most of it. */
  name: string;
};

/** `latest`: when it was last published or updated. */
export type Site = { kind: 'Q-App' | 'website'; name: string; since: number; latest: number };

export type Work = {
  sites: Site[];
  apps: AppWork[];
  /** How many pieces of work: sites and everything made with an app. */
  total: number;
  /** How many publishes of any kind are under each name; empty in a copy from before they were counted. */
  byName: ReadonlyMap<string, number>;
};

type AppKind = Pick<AppWork, 'app' | 'on' | 'logo' | 'one' | 'many'> & {
  /** The app's page of everything one person made with it, by their name. */
  page?: (name: string) => string;
  /** The app's page of one piece of it. */
  item?: (name: string, identifier: string) => string;
  /** Where to look for it on QDN, when the app has no page for a person: the service, and how its identifiers start. */
  find?: readonly [service: string, prefix: string];
};

/** `qortal://APP/<app>/<part>/…`, as Hub opens it. */
const appLink = (app: string, ...parts: string[]) => `qortal://APP/${app}/${parts.map(encodeURIComponent).join('/')}`;

const kind = (app: string, one: string, more: Partial<AppKind> = {}): AppKind => ({
  app,
  on: app,
  logo: more.on ?? app,
  one,
  many: `${one}s`,
  ...more,
});

/** Checked against each app's own routes. */
const Q_TUBE = kind('Q-Tube', 'video', { page: (n) => appLink('Q-Tube', 'channel', n) });
const Q_TUBE_LISTS = kind('Q-Tube playlists', 'playlist', {
  on: 'Q-Tube',
  page: (n) => appLink('Q-Tube', 'channel', n, 'playlists'),
});
const TORQ = kind('Torq', 'post', { page: (n) => appLink('Torq', 'user', n) });
const Q_BLOG = kind('Q-Blog', 'post', { page: (n) => appLink('Q-Blog', n) });
const SUBWIRE = kind('SubWire', 'article', { page: (n) => appLink('SubWire', 'author', n) });
const Q_SHARE = kind('Q-Share', 'file', { page: (n) => appLink('Q-Share', 'channel', n) });
const Q_MUSIC = kind('Q-Music', 'track', { page: (n) => appLink('Q-Music', 'publishers', n) });
const EAR_BUMP = kind('Ear-Bump', 'track', { find: ['AUDIO', 'earbump'] });
const Q_FUND = kind('Q-Fund', 'campaign', {
  item: (n, id) => appLink('Q-Fund', 'crowdfund', n, id),
  find: ['DOCUMENT', 'q-fund_crowdfund_'],
});
const Q_SHOP = kind('Q-Shop', 'shop', { item: (n, id) => appLink('Q-Shop', n, id), find: ['STORE', 'q-store-general-'] });
const Q_PODCASTS = kind('Q-Podcasts', 'episode', { find: ['PODCAST', 'qpodcasts-episode-'] });
const FILES = kind('Files', 'file', { on: 'QDN', logo: 'Q-Manager', find: ['FILE', ''] });
const AUDIO = kind('Audio', 'recording', { on: 'QDN', logo: null, find: ['AUDIO', ''] });

const KINDS = [
  Q_TUBE, Q_TUBE_LISTS, TORQ, Q_BLOG, SUBWIRE, Q_SHARE, Q_MUSIC, EAR_BUMP, Q_FUND, Q_SHOP, Q_PODCASTS, FILES, AUDIO,
];

/** The kind of work an app's name stands for, as a saved copy keeps it. */
export function kindNamed(app: string): AppKind | null {
  return KINDS.find((k) => k.app === app) ?? null;
}

/** The page of everything someone made with an app, or null when the app has none. */
export function workLink(work: Pick<AppWork, 'app' | 'name'>): string | null {
  return (work.name && kindNamed(work.app)?.page?.(work.name)) || null;
}

/** The app itself, for work it has no closer page for; null when no app shows it. */
export function appHome(app: string): string | null {
  const k = kindNamed(app);
  return k && k.on !== 'QDN' ? `qortal://APP/${k.on}` : null;
}

/** Torq (once Quitter) and SubWire hash the app and the kind of thing into the identifier. */
const TORQ_APP = 'MhNiRYdzkaP9dz';
const TORQ_POST = 'kX47dT';
const SUBWIRE_APP = '7l1NGsWiY0SgPb';
const SUBWIRE_WORK = new Set(['FJVWQM', 'eEGFM7']);

/** Parts of other things, never work of their own. */
const PART_OF_ANOTHER = /_metadata|_thumb|_cover|_preview|_cm_|_like_|_profile|datacontainer|^idx[-_]/;

/** The app a resource is a piece of work in, or null when it isn't one. */
export function appOf(service: string, identifier: string): AppKind | null {
  const svc = service.toUpperCase();
  const id = identifier.trim();
  const low = id.toLowerCase();
  if (!id || low === 'default' || svc.endsWith('_PRIVATE')) return null;
  // Q-Tube names some playlists "…_metadata".
  if (low.startsWith('qtube_playlist_')) return low.includes('_cm_') ? null : Q_TUBE_LISTS;
  if (PART_OF_ANOTHER.test(low)) return null;

  const parts = id.split('-');
  if (parts[0] === TORQ_APP) return svc === 'DOCUMENT' && parts[1] === TORQ_POST ? TORQ : null;
  if (parts[0] === SUBWIRE_APP) return svc === 'DOCUMENT' && SUBWIRE_WORK.has(parts[1] ?? '') ? SUBWIRE : null;

  switch (svc) {
    case 'VIDEO':
      return low.startsWith('qtube_') ? Q_TUBE : null;
    case 'PODCAST':
      return low.startsWith('qpodcasts-episode-') ? Q_PODCASTS : null;
    case 'BLOG_POST':
      return low.includes('-post-') ? Q_BLOG : null;
    case 'AUDIO':
      if (low.startsWith('enjoymusic')) return Q_MUSIC;
      if (low.startsWith('earbump')) return EAR_BUMP;
      return AUDIO;
    case 'FILE':
    case 'FILES':
      // Pictures and attachments inside group posts and pages belong to those.
      if (low.startsWith('qms-') || low.startsWith('grp-')) return null;
      return low.startsWith('qshare_file_') ? Q_SHARE : FILES;
    case 'STORE':
      return low.startsWith('q-store-general-') ? Q_SHOP : null;
    case 'DOCUMENT':
      return low.startsWith('q-fund_crowdfund_') ? Q_FUND : null;
    default:
      return null;
  }
}

/** A site or app named as a test ("Q-Trade-TESTING") isn't shown as work. */
export function isTestName(name: string): boolean {
  return /(^|[-_ .])test(ing)?($|[-_ .\d])/i.test(name);
}

/** Sorts resources into sites and work by app, the most first. */
export function workOf(resources: readonly Resource[]): Work {
  const sites = new Map<string, Site>();
  const apps = new Map<string, AppWork>();
  const names = new Map<string, Map<string, number>>();
  const byName = new Map<string, number>();
  const seen = new Set<string>();
  for (const r of resources) {
    const name = (r.name ?? '').trim();
    const svc = (r.service ?? '').toUpperCase();
    const id = (r.identifier ?? '').trim();
    const at = r.created || r.updated || 0;
    const latest = Math.max(at, r.updated ?? 0);
    const key = `${name}\n${svc}\n${id}`;
    if (!name || r.size === DELETED_SIZE || seen.has(key)) continue;
    seen.add(key);
    byName.set(name, (byName.get(name) ?? 0) + 1);
    if (svc === 'APP' || svc === 'WEBSITE') {
      if (isTestName(name)) continue;
      const site = sites.get(`${svc}\n${name}`);
      if (!site) {
        sites.set(`${svc}\n${name}`, { kind: svc === 'APP' ? 'Q-App' : 'website', name, since: at, latest });
        continue;
      }
      if (at > 0 && (site.since === 0 || at < site.since)) site.since = at;
      site.latest = Math.max(site.latest, latest);
      continue;
    }
    const app = appOf(svc, id);
    if (!app) continue;
    const by = names.get(app.app) ?? new Map<string, number>();
    names.set(app.app, by.set(name, (by.get(name) ?? 0) + 1));
    const work = apps.get(app.app);
    if (!work) {
      apps.set(app.app, { app: app.app, on: app.on, logo: app.logo, one: app.one, many: app.many, count: 1, since: at, latest, name });
      continue;
    }
    work.count += 1;
    if (at > 0 && (work.since === 0 || at < work.since)) work.since = at;
    work.latest = Math.max(work.latest, latest);
  }
  for (const work of apps.values()) {
    work.name = [...names.get(work.app)!].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
  }
  const total = sites.size + [...apps.values()].reduce((sum, a) => sum + a.count, 0);
  return {
    total,
    byName,
    sites: [...sites.values()].sort((a, b) =>
      a.kind === b.kind ? a.since - b.since : a.kind === 'Q-App' ? -1 : 1,
    ),
    apps: [...apps.values()].sort((a, b) => b.count - a.count || a.app.localeCompare(b.app)),
  };
}

/** Q-Apps, websites and what was made with each app, the last published or updated first. */
export function newestFirst(work: Pick<Work, 'sites' | 'apps'>): (Site | AppWork)[] {
  return [...work.sites, ...work.apps].sort((a, b) => b.latest - a.latest);
}

/** One piece of work, for a list of them. */
export type Item = { key: string; title: string; at: number; link: string | null };

/** The pieces made with one app, the newest first. */
export function itemsOf(resources: readonly Resource[], app: string): Item[] {
  const k = kindNamed(app);
  const out = new Map<string, Item>();
  for (const r of resources) {
    const name = r.name?.trim() ?? '';
    const id = r.identifier?.trim() ?? '';
    if (!k || !name || r.size === DELETED_SIZE || appOf(r.service ?? '', id)?.app !== app) continue;
    const title = r.metadata?.title?.trim() || id;
    if (title === DELETED_TITLE) continue;
    const key = `${name}/${id}`;
    out.set(key, {
      key,
      title,
      at: r.created || r.updated || 0,
      link: k.item?.(name, id) ?? null,
    });
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}
