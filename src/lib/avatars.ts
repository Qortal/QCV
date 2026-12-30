/**
 * Avatar state shared by every <Avatar> of the same name.
 *
 * `/arbitrary/THUMBNAIL/<name>/qortal_avatar?async=true` answers 404 while the
 * node is still fetching an avatar it doesn't hold yet, so a first miss often
 * isn't final. After a miss we ask the node whether the name ever published
 * an avatar: if not, show the placeholder (and look again later); if it did,
 * keep retrying in the background with growing gaps and swap the real avatar
 * in everywhere once it loads. The `qortal://` scheme isn't used: Hub's
 * Content-Security-Policy blocks it for images.
 */

function avatarUrl(name: string): string {
  return `/arbitrary/THUMBNAIL/${encodeURIComponent(name)}/qortal_avatar?async=true`;
}

/** Shown for an account without an avatar. */
export const NO_AVATAR =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8a94a6"/>' +
      '<circle cx="32" cy="25" r="11" fill="#eef1f6"/><path d="M10 58c2-13 11-19 22-19s20 6 22 19z" fill="#eef1f6"/></svg>',
  );

type Entry =
  | { kind: 'ok' | 'unknown'; version: number }
  | { kind: 'none'; version: number; until: number }
  | { kind: 'retrying'; version: number; attempt: number };

/** Gaps between background retries for an avatar that exists but isn't on the node yet. */
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 45_000, 120_000, 300_000];
/** A name without a published avatar (or one that never arrived) is asked about again after this. */
const NONE_RECHECK_MS = 10 * 60 * 1000;
const STATUS_TIMEOUT_MS = 15_000;

const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const timers = new Map<string, number>();

function set(name: string, entry: Entry): void {
  entries.set(name, entry);
  listeners.get(name)?.forEach((fn) => fn());
}

function get(name: string): Entry {
  const e = entries.get(name);
  if (e?.kind === 'none' && Date.now() >= e.until) {
    const fresh: Entry = { kind: 'unknown', version: e.version + 1 };
    entries.set(name, fresh);
    return fresh;
  }
  return e ?? { kind: 'unknown', version: 0 };
}

function nodeUrl(name: string, version: number): string {
  // A new query per retry so the browser asks the node again.
  return version > 0 ? `${avatarUrl(name)}&r=${version}` : avatarUrl(name);
}

/** null = show the placeholder; otherwise the URL to render. */
export function avatarSrc(name: string): string | null {
  if (!name) return null;
  const e = get(name);
  return e.kind === 'ok' || e.kind === 'unknown' ? nodeUrl(name, e.version) : null;
}

/** Stable value that changes whenever this name's avatar state changes. */
export function avatarSnapshot(name: string): string {
  const e = get(name);
  return `${e.kind}:${e.version}`;
}

export function subscribeAvatar(name: string, fn: () => void): () => void {
  let subs = listeners.get(name);
  if (!subs) listeners.set(name, (subs = new Set()));
  subs.add(fn);
  return () => {
    subs!.delete(fn);
    if (subs!.size === 0) listeners.delete(name);
  };
}

export function avatarLoaded(name: string): void {
  const e = get(name);
  if (e.kind !== 'ok') set(name, { kind: 'ok', version: e.version });
}

async function avatarPublished(name: string): Promise<boolean | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), STATUS_TIMEOUT_MS);
  try {
    const res = await fetch(
      `/arbitrary/resource/status/THUMBNAIL/${encodeURIComponent(name)}/qortal_avatar?build=true`,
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
function markNone(name: string): void {
  const version = get(name).version;
  set(name, { kind: 'none', version, until: Date.now() + NONE_RECHECK_MS });
  window.clearTimeout(timers.get(name));
  timers.set(
    name,
    window.setTimeout(() => {
      timers.delete(name);
      set(name, { kind: 'unknown', version: version + 1 });
    }, NONE_RECHECK_MS),
  );
}

function scheduleRetry(name: string, attempt: number): void {
  const version = get(name).version;
  if (attempt >= RETRY_DELAYS_MS.length) {
    markNone(name);
    return;
  }
  set(name, { kind: 'retrying', version, attempt });
  window.clearTimeout(timers.get(name));
  timers.set(
    name,
    window.setTimeout(() => {
      timers.delete(name);
      // Off screen in Hub (or nobody shows it any more): try again later.
      if (!listeners.has(name)) {
        set(name, { kind: 'unknown', version: version + 1 });
        return;
      }
      // Load it off-screen; only swap it in once it really arrived.
      const img = new Image();
      img.onload = () => set(name, { kind: 'ok', version: version + 1 });
      img.onerror = () => {
        entries.set(name, { kind: 'retrying', version: version + 1, attempt });
        scheduleRetry(name, attempt + 1);
      };
      img.src = nodeUrl(name, version + 1);
    }, RETRY_DELAYS_MS[attempt]),
  );
}

/** An <img> for this name failed: find out whether to wait for it or give up for now. */
export function avatarFailed(name: string): void {
  const e = get(name);
  if (e.kind === 'retrying' || e.kind === 'none') return; // already being handled
  set(name, { kind: 'retrying', version: e.version, attempt: 0 });
  void avatarPublished(name).then((published) => {
    if (published === false) {
      markNone(name);
    } else {
      scheduleRetry(name, 0);
    }
  });
}
