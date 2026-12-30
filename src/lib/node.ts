/**
 * Reads from the Qortal node that serves the app: plain GETs on its own
 * origin, nothing else. QCV never talks to any other server.
 */

export class NodeError extends Error {
  /** The HTTP status, or 0 when the node didn't answer. */
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'NodeError';
    this.status = status;
  }
}

const TIMEOUT_MS = 60_000;

/** GET `path` as JSON. Rejects with a NodeError, or an AbortError when `signal` aborts. */
export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const ctl = new AbortController();
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    ctl.abort();
  }, TIMEOUT_MS);
  const stop = () => ctl.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const res = await fetch(path, { headers: { Accept: 'application/json' }, signal: ctl.signal });
    if (!res.ok) throw new NodeError(`The node answered ${res.status}.`, res.status);
    const text = await res.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new NodeError('The node’s answer could not be read.', res.status);
    }
  } catch (e) {
    if (e instanceof NodeError || signal?.aborted) throw e;
    throw new NodeError(slow ? 'The node took too long to answer.' : 'The node didn’t answer.', 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/** A list, or [] when the node answers with something else. */
export async function getList<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const body = await getJson<unknown>(path, signal);
  return Array.isArray(body) ? (body as T[]) : [];
}

/** True for a string that looks like a Qortal account's address (34 base58 characters from "Q"). */
export function isAddress(value: string): boolean {
  return /^Q[1-9A-HJ-NP-Za-km-z]{33}$/.test(value.trim());
}

/** Runs `task` on every item, `at` a time. A task that fails gives null. */
export async function mapSome<T, R>(items: readonly T[], at: number, task: (item: T) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array<R | null>(items.length).fill(null);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await task(items[i]!).catch(() => null);
    }
  };
  await Promise.all(Array.from({ length: Math.min(at, items.length) }, lane));
  return out;
}
