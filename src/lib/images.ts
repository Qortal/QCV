/**
 * Pictures on QDN (people's, apps' and groups' avatars, and a CV's own
 * pictures), each with one state shared by every <img> that shows it.
 *
 * `/arbitrary/<service>/<name>/<identifier>?async=true` answers 404 while the
 * node is still fetching a picture it doesn't hold yet, so a first miss often
 * isn't final. After a miss we ask the node whether it was ever published: if
 * not, show the stand-in (and look again later); if it was, keep retrying in
 * the background with growing gaps and swap the real one in everywhere once it
 * loads. The `qortal://` scheme isn't used: Hub's Content-Security-Policy
 * blocks it for images.
 */

/** `<service>/<name>/<identifier>`, encoded, with `#<version>` after it when it can change. '' for none. */
export type ImageRef = string;

function refTo(service: string, name: string, identifier: string, version?: number): ImageRef {
  if (!name) return '';
  return `${service}/${encodeURIComponent(name)}/${identifier}${version ? `#${version}` : ''}`;
}

/** A name's avatar: a person's, an app's or a website's. */
export const avatarOf = (name: string): ImageRef => refTo('THUMBNAIL', name, 'qortal_avatar');

/** A group's avatar, published by its owner (as Hub does). */
export const groupAvatarOf = (owner: string, groupId: number): ImageRef =>
  refTo('THUMBNAIL', owner, `qortal_group_avatar_${groupId}`);

/** What the Q-Assets app calls an asset's picture. */
export const assetImageName = (id: number, asset: string): string => `asset${id}_${asset}_aavatar`;
export const assetImageOf = (name: string, id: number, asset: string): ImageRef =>
  refTo('IMAGE', name, encodeURIComponent(assetImageName(id, asset)));

export const PICTURE_SERVICE = 'IMAGE';
/** Never change these: published pictures are found by them. */
export const pictureIdentifier = (slot: number): string => `qcv-picture-${slot}`;

/** A picture on someone's CV; `at` is when it was published, so a new one is never mistaken for the last. */
export const pictureOf = (name: string, slot: number, at: number): ImageRef =>
  refTo(PICTURE_SERVICE, name, pictureIdentifier(slot), at);

const svgUrl = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`)}`;

/** An empty pixel, where no stand-in is wanted. */
export const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Shown for an account without a name. */
export const NO_AVATAR = svgUrl(
  '<rect width="64" height="64" fill="#8a94a6"/><circle cx="32" cy="25" r="11" fill="#eef1f6"/>' +
    '<path d="M10 58c2-13 11-19 22-19s20 6 22 19z" fill="#eef1f6"/>',
);

/** The two colours of a name's tile, always the same for the same name. */
function tile(name: string, inside: string): string {
  let hue = 0;
  for (const ch of name) hue = (hue * 31 + (ch.codePointAt(0) ?? 0)) % 360;
  return svgUrl(
    `<defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${hue} 52% 46%)"/><stop offset="1" stop-color="hsl(${
      (hue + 38) % 360
    } 56% 30%)"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/>${inside}`,
  );
}

/** A coloured tile with the name's first letter. */
export function letterTile(name: string): string {
  const letter = (Array.from(name.trim().replace(/^[^\p{L}\p{N}]+/u, ''))[0] ?? '#').toUpperCase();
  const safe = letter.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  return tile(
    name,
    `<text x="32" y="43" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="31" font-weight="700" fill="#fff">${safe}</text>`,
  );
}

/** The same colours without the letter, for a cover. */
export const plainTile = (name: string): string => (name ? tile(name, '') : NOTHING);

/** One frame of a picture that may move, `width` wide at most; null when the browser won't let it be read. */
export function stillOf(img: HTMLImageElement, width: number): string | null {
  if (!img.naturalWidth || !img.naturalHeight) return null;
  const scale = Math.min(1, width / img.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  try {
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL();
  } catch {
    return null;
  }
}

type Entry =
  | { kind: 'ok' | 'unknown'; version: number }
  | { kind: 'none'; version: number; until: number }
  | { kind: 'retrying'; version: number; attempt: number };

/** Gaps between background retries for a picture that exists but isn't on the node yet. */
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 45_000, 120_000, 300_000];
/** One that was never published (or never arrived) is asked about again after this. */
const NONE_RECHECK_MS = 10 * 60 * 1000;
const STATUS_TIMEOUT_MS = 15_000;

/** Pictures the user has just published: the node can't give them before they are in a block. */
const ownCopies = new Map<ImageRef, string>();

export function showOwnCopy(ref: ImageRef, dataUrl: string): void {
  ownCopies.set(ref, dataUrl);
  listeners.get(ref)?.forEach((fn) => fn());
}

const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const timers = new Map<string, number>();

function set(ref: string, entry: Entry): void {
  entries.set(ref, entry);
  listeners.get(ref)?.forEach((fn) => fn());
}

function get(ref: string): Entry {
  const e = entries.get(ref);
  if (e?.kind === 'none' && Date.now() >= e.until) {
    const fresh: Entry = { kind: 'unknown', version: e.version + 1 };
    entries.set(ref, fresh);
    return fresh;
  }
  return e ?? { kind: 'unknown', version: 0 };
}

function nodeUrl(ref: ImageRef, attempt: number): string {
  const [path, version] = ref.split('#');
  // A new query for each retry, so the browser asks the node again.
  return `/arbitrary/${path}?async=true${version ? `&v=${version}` : ''}${attempt > 0 ? `&r=${attempt}` : ''}`;
}

/** null = show the stand-in; otherwise the URL to show. */
export function imageSrc(ref: ImageRef): string | null {
  if (!ref) return null;
  const own = ownCopies.get(ref);
  if (own) return own;
  const e = get(ref);
  return e.kind === 'ok' || e.kind === 'unknown' ? nodeUrl(ref, e.version) : null;
}

/** Stable value that changes whenever this picture's state changes. */
export function imageState(ref: string): string {
  const e = get(ref);
  return `${e.kind}:${e.version}:${ownCopies.has(ref)}`;
}

export function subscribeImage(ref: string, fn: () => void): () => void {
  let subs = listeners.get(ref);
  if (!subs) listeners.set(ref, (subs = new Set()));
  subs.add(fn);
  return () => {
    subs!.delete(fn);
    if (subs!.size === 0) listeners.delete(ref);
  };
}

export function imageLoaded(ref: string): void {
  const e = get(ref);
  if (e.kind !== 'ok') set(ref, { kind: 'ok', version: e.version });
}

async function wasPublished(ref: string): Promise<boolean | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), STATUS_TIMEOUT_MS);
  try {
    const res = await fetch(
      `/arbitrary/resource/status/${ref.split('#')[0]}?build=true`,
      { signal: ctrl.signal },
    );
    if (!res.ok) return res.status === 404 ? false : null;
    const body = (await res.json()) as { status?: string };
    if (body?.status === 'NOT_PUBLISHED') return false;
    return true;
  } catch {
    return null; // node busy or unreachable — treat as "maybe", and retry
  } finally {
    window.clearTimeout(timer);
  }
}

/** Show the placeholder for now; on screen, look again once the recheck time comes. */
function markNone(ref: string): void {
  const version = get(ref).version;
  set(ref, { kind: 'none', version, until: Date.now() + NONE_RECHECK_MS });
  window.clearTimeout(timers.get(ref));
  timers.set(
    ref,
    window.setTimeout(() => {
      timers.delete(ref);
      set(ref, { kind: 'unknown', version: version + 1 });
    }, NONE_RECHECK_MS),
  );
}

function scheduleRetry(ref: string, attempt: number): void {
  const version = get(ref).version;
  if (attempt >= RETRY_DELAYS_MS.length) {
    markNone(ref);
    return;
  }
  set(ref, { kind: 'retrying', version, attempt });
  window.clearTimeout(timers.get(ref));
  timers.set(
    ref,
    window.setTimeout(() => {
      timers.delete(ref);
      // Off screen in Hub (or nobody shows it any more): try again later.
      if (!listeners.has(ref)) {
        set(ref, { kind: 'unknown', version: version + 1 });
        return;
      }
      // Load it off-screen; only swap it in once it really arrived.
      const img = new Image();
      img.onload = () => set(ref, { kind: 'ok', version: version + 1 });
      img.onerror = () => {
        entries.set(ref, { kind: 'retrying', version: version + 1, attempt });
        scheduleRetry(ref, attempt + 1);
      };
      img.src = nodeUrl(ref, version + 1);
    }, RETRY_DELAYS_MS[attempt]),
  );
}

/** An <img> of this picture failed: find out whether to wait for it or give up for now. */
export function imageFailed(ref: string): void {
  const e = get(ref);
  if (e.kind === 'retrying' || e.kind === 'none') return; // already being handled
  set(ref, { kind: 'retrying', version: e.version, attempt: 0 });
  void wasPublished(ref).then((published) => {
    if (published === false) {
      markNone(ref);
    } else {
      scheduleRetry(ref, 0);
    }
  });
}
