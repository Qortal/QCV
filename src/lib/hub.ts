/**
 * Qortal Hub (or GO) around the app: what needs the user's own Hub, asked
 * for with `qortalRequest`: who they are, saving a file, opening a link, and
 * publishing their own pinned CV. Hub asks them before each publish.
 */

type HubRequest = { action: string; [key: string]: unknown };
type RequestFn = (request: HubRequest) => Promise<unknown>;

/** Core's q-apps.js declares it as a top-level const, so it is not a property of `window`. */
declare const qortalRequest: RequestFn | undefined;

function requestFn(): RequestFn | null {
  if (typeof qortalRequest === 'function') return qortalRequest;
  const onWindow = (window as Window & { qortalRequest?: RequestFn }).qortalRequest;
  return typeof onWindow === 'function' ? onWindow : null;
}

/** True when there is someone to ask: Hub, GO, or a web gateway's own answers. */
export function canAskHub(): boolean {
  return requestFn() !== null;
}

/**
 * Hub allows a publish 30 minutes. Giving up before Hub does would invite a
 * second try, and a second fee, while the first was still going out.
 */
const PUBLISH_MS = 31 * 60_000;

type TimedFn = (request: HubRequest, timeoutMs: number) => Promise<unknown>;
declare const qortalRequestWithTimeout: TimedFn | undefined;

async function ask(request: HubRequest): Promise<unknown> {
  const fn = requestFn();
  if (!fn) throw new Error('Open QCV in Qortal Hub for this.');
  const answer = await fn(request);
  // Hub can resolve with an error instead of rejecting.
  if (answer && typeof answer === 'object' && 'error' in answer && answer.error) throw answer;
  return answer;
}

/** Hub and GO answer this at once; nobody does when a node's own page is open in a browser. */
const WHICH_UI_MS = 3_000;
let asked: Promise<boolean> | null = null;
let waited: Promise<boolean> | null = null;

/**
 * True inside Hub or GO. Hub 3.0 and GO show an app in a frame; Hub 3.1 shows
 * it as a page of its own, so a frame alone is no test: Hub is asked. An answer
 * that comes after the wait counts from the next call on.
 */
export function insideHub(): Promise<boolean> {
  const context = (window as Window & { _qdnContext?: string })._qdnContext;
  if (context === 'gateway' || context === 'domainMap' || !canAskHub()) return Promise.resolve(false);
  if (window.parent !== window) return Promise.resolve(true);
  asked ??= ask({ action: 'WHICH_UI' }).then(Boolean, () => {
    // No answer at all: the next call asks, and waits, again.
    asked = null;
    waited = null;
    return false;
  });
  waited ??= new Promise((done) => setTimeout(() => done(false), WHICH_UI_MS));
  return Promise.race([asked, waited]);
}

/** The user's address: Hub asks them first. null when Hub answers without one. */
export async function askUserAddress(): Promise<string | null> {
  const answer = (await ask({ action: 'GET_USER_ACCOUNT' })) as { address?: unknown } | null;
  const address = typeof answer?.address === 'string' ? answer.address.trim() : '';
  return address || null;
}

/** Something to publish; `data64` is its bytes as base64. */
export type Publish = {
  name: string;
  service: string;
  identifier: string;
  title: string;
  description: string;
  data64: string;
  filename?: string;
};

export function jsonBase64(data: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}

/**
 * Publishes to QDN under one of the user's names: Hub shows the fees and asks
 * them once for all of it. Rejects when any of it wasn't published.
 */
export async function publish(resources: readonly Publish[]): Promise<void> {
  const [only] = resources;
  if (!only) return;
  const request: HubRequest =
    resources.length === 1
      ? { action: 'PUBLISH_QDN_RESOURCE', ...only }
      : { action: 'PUBLISH_MULTIPLE_QDN_RESOURCES', resources };
  if (typeof qortalRequestWithTimeout === 'function') {
    const answer = await qortalRequestWithTimeout(request, PUBLISH_MS);
    if (answer && typeof answer === 'object' && 'error' in answer && answer.error) throw answer;
    return;
  }
  await ask(request);
}

/** Opens a `qortal://` link in a new Hub tab. */
export async function openInHub(link: string): Promise<void> {
  await ask({ action: 'OPEN_NEW_TAB', qortalLink: link });
}

/**
 * Saves a file: through Hub, which asks the user first, elsewhere as a
 * download. True once Hub has saved it (a download can still be cancelled).
 */
export async function saveFile(blob: Blob, filename: string): Promise<boolean> {
  if (await insideHub()) {
    await ask({ action: 'SAVE_FILE', blob, filename, mimeType: blob.type });
    return true;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return false;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      // No clipboard at all: reported as not copied.
    }
    box.remove();
    return ok;
  }
}

/** A readable message from what `qortalRequest` rejects with: an Error, a string, `{ error }` or `{ message }`. */
export function errorText(error: unknown, fallback = 'Something went wrong.'): string {
  if (typeof error === 'string') return error || fallback;
  const e = error as { error?: unknown; message?: unknown } | null;
  if (typeof e?.error === 'string' && e.error) return e.error;
  // Several publishes in one, and some of them failed: the first reason says why.
  const failed = (e?.error as { unsuccessfulPublishes?: { reason?: unknown }[] } | null | undefined)?.unsuccessfulPublishes;
  if (typeof failed?.[0]?.reason === 'string' && failed[0].reason) return failed[0].reason;
  if (typeof e?.message === 'string' && e.message) return e.message;
  return fallback;
}

// Hub's "user declined" messages in its twelve languages share these roots.
const DECLINED = /declin|cancel|rechaz|refus|ablehn|abgelehnt|отклон|拒否|拒绝|kieltäyt|keeldus|rifiut|recus|رفض/i;

/** True when the user said no in Hub's dialog: not an error. */
export function isDecline(error: unknown): boolean {
  const e = error as { error?: { cancelled?: unknown } } | null;
  if (e && typeof e === 'object' && e.error && typeof e.error === 'object' && e.error.cancelled) return true;
  return DECLINED.test(errorText(error, ''));
}
