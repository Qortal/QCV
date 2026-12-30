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
};

/** What Q-Apps publish over a resource to delete it takes this many bytes. */
const DELETED_SIZE = 32;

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
};

export type Site = { kind: 'Q-App' | 'website'; name: string; since: number };

export type Work = { sites: Site[]; apps: AppWork[] };

type AppKind = Pick<AppWork, 'app' | 'on' | 'logo' | 'one' | 'many'>;

const kind = (app: string, one: string, on = app, logo: string | null = on): AppKind => ({ app, on, logo, one, many: `${one}s` });

const Q_TUBE = kind('Q-Tube', 'video');
const Q_TUBE_LISTS = kind('Q-Tube playlists', 'playlist', 'Q-Tube');
const TORQ = kind('Torq', 'post');
const Q_BLOG = kind('Q-Blog', 'post');
const SUBWIRE = kind('SubWire', 'article');
const Q_SHARE = kind('Q-Share', 'file');
const Q_MUSIC = kind('Q-Music', 'track');
const EAR_BUMP = kind('Ear-Bump', 'track');
const Q_FUND = kind('Q-Fund', 'campaign');
const Q_SHOP = kind('Q-Shop', 'shop');
const Q_PODCASTS = kind('Q-Podcasts', 'episode');
const FILES = kind('Files', 'file', 'QDN', 'Q-Manager');
const AUDIO = kind('Audio', 'recording', 'QDN', null);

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
  const seen = new Set<string>();
  for (const r of resources) {
    const name = (r.name ?? '').trim();
    const svc = (r.service ?? '').toUpperCase();
    const id = (r.identifier ?? '').trim();
    const at = r.created || r.updated || 0;
    const key = `${name}\n${svc}\n${id}`;
    if (!name || r.size === DELETED_SIZE || seen.has(key)) continue;
    seen.add(key);
    if (svc === 'APP' || svc === 'WEBSITE') {
      if (isTestName(name)) continue;
      const site = sites.get(`${svc}\n${name}`);
      if (!site) sites.set(`${svc}\n${name}`, { kind: svc === 'APP' ? 'Q-App' : 'website', name, since: at });
      else if (at > 0 && (site.since === 0 || at < site.since)) site.since = at;
      continue;
    }
    const app = appOf(svc, id);
    if (!app) continue;
    const latest = Math.max(at, r.updated ?? 0);
    const work = apps.get(app.app);
    if (!work) {
      apps.set(app.app, { ...app, count: 1, since: at, latest });
      continue;
    }
    work.count += 1;
    if (at > 0 && (work.since === 0 || at < work.since)) work.since = at;
    work.latest = Math.max(work.latest, latest);
  }
  return {
    sites: [...sites.values()].sort((a, b) =>
      a.kind === b.kind ? a.since - b.since : a.kind === 'Q-App' ? -1 : 1,
    ),
    apps: [...apps.values()].sort((a, b) => b.count - a.count || a.app.localeCompare(b.app)),
  };
}

/** How many pieces of work: sites and everything made with an app. */
export function workCount(work: Work): number {
  return work.sites.length + work.apps.reduce((sum, a) => sum + a.count, 0);
}
