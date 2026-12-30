/**
 * Pinned CVs. An account pins its own by publishing one small JSON resource
 * under its primary name, with what it wrote about itself. Unpinning publishes
 * over it. Anyone can read them; only the name's owner can write theirs.
 */
import { publishJson } from './hub';
import { primaryName } from './names';
import { getJson, getList, mapSome } from './node';

/** Never change these: published pins are found and read by them. */
export const PIN_IDENTIFIER = 'qcv-cv';
const PIN_SCHEMA = 'qcv-pinned-cv-v1';

export const ABOUT_MAX = 1_000;

export type Pin = {
  address: string;
  /** What the account wrote about itself: plain text, '' when nothing. */
  about: string;
  pinnedAt: number;
  updatedAt: number;
};

/** A record as published: a pin, or the mark that one was taken down. */
type PinRecord = Pin & { schema: string; removed?: boolean };

export type PinnedCv = Pin & { name: string };

/** Line breaks kept, other control characters and long gaps not. */
export function cleanAbout(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, ABOUT_MAX);
}

/** Reads a published record; null for anything else. */
export function parseRecord(body: unknown): PinRecord | null {
  const r = body as Partial<Record<keyof PinRecord, unknown>> | null;
  if (!r || typeof r !== 'object' || r.schema !== PIN_SCHEMA || typeof r.address !== 'string') return null;
  const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  return {
    schema: PIN_SCHEMA,
    address: r.address,
    about: typeof r.about === 'string' ? cleanAbout(r.about) : '',
    pinnedAt: time(r.pinnedAt),
    updatedAt: time(r.updatedAt),
    removed: r.removed === true,
  };
}

type Row = { name?: string; identifier?: string; created?: number; updated?: number };

const search = `/arbitrary/resources/search?service=JSON&identifier=${PIN_IDENTIFIER}&excludeblocked=true&mode=ALL&reverse=true`;
const bodyPath = (name: string) => `/arbitrary/JSON/${encodeURIComponent(name)}/${PIN_IDENTIFIER}`;

/**
 * What the user just published, by name: the node lists it only once it is in
 * a block. Kept across reloads so nobody pays to pin twice.
 */
const JUST_KEY = 'qcv-just-published';
const JUST_KEEP_MS = 60 * 60_000;

type Just = { name: string; record: PinRecord };

function justPublished(): Just | null {
  try {
    const kept = JSON.parse(localStorage.getItem(JUST_KEY) ?? 'null') as { name?: unknown; record?: unknown } | null;
    const record = parseRecord(kept?.record);
    if (!record || typeof kept?.name !== 'string' || Date.now() - record.updatedAt > JUST_KEEP_MS) return null;
    return { name: kept.name, record };
  } catch {
    return null;
  }
}

/** The newer of what the node has and what was just published. */
function latest(name: string, record: PinRecord | null): PinRecord | null {
  const just = justPublished();
  return just?.name === name && just.record.updatedAt > (record?.updatedAt ?? 0) ? just.record : record;
}

/** The record `name` published, or null when it never did. Rejects when it exists but can't be read yet. */
async function readRecord(name: string, signal?: AbortSignal): Promise<PinRecord | null> {
  const rows = await getList<Row>(`${search}&name=${encodeURIComponent(name)}&exactmatchnames=true&limit=20`, signal);
  const row = rows.find((r) => r.identifier === PIN_IDENTIFIER);
  return row ? parseRecord(await getJson(bodyPath(name), signal)) : null;
}

/** An account's own pin, or null. */
export async function readPin(address: string, signal?: AbortSignal): Promise<PinnedCv | null> {
  const name = await primaryName(address);
  if (!name) return null;
  const record = latest(name, await readRecord(name, signal));
  return record && !record.removed && record.address === address ? pinOf(name, record) : null;
}

function pinOf(name: string, r: PinRecord): PinnedCv {
  return { name, address: r.address, about: r.about, pinnedAt: r.pinnedAt || r.updatedAt, updatedAt: r.updatedAt };
}

const PAGE = 100;
const MOST = 1_000;

export type PinList = {
  pins: PinnedCv[];
  /** Pins the node knows of but couldn't read just now. */
  unread: number;
};

/**
 * Every pinned CV, the newest first. A pin counts only when the name that
 * published it is the primary name of the account it is for: a name can be
 * sold, and its next owner must not get someone else's words.
 */
export async function readPins(signal?: AbortSignal): Promise<PinList> {
  const names = new Set<string>();
  for (let offset = 0; offset < MOST; offset += PAGE) {
    const page = await getList<Row>(`${search}&limit=${PAGE}&offset=${offset}`, signal);
    for (const row of page) if (row.name && row.identifier === PIN_IDENTIFIER) names.add(row.name);
    if (page.length < PAGE) break;
  }
  const just = justPublished();
  if (just) names.add(just.name);

  let unread = 0;
  const found = await mapSome([...names], 6, async (name) => {
    try {
      const mine = just?.name === name;
      const read = await getJson(bodyPath(name), signal).catch((e: unknown) => {
        if (mine) return null;
        throw e;
      });
      const record = latest(name, parseRecord(read));
      if (!record || record.removed || (await primaryName(record.address)) !== name) return null;
      return pinOf(name, record);
    } catch (e) {
      if (!signal?.aborted) unread += 1;
      throw e;
    }
  });
  return { pins: found.filter((p) => p !== null).sort((a, b) => b.pinnedAt - a.pinnedAt), unread };
}

async function publish(name: string, record: PinRecord): Promise<void> {
  await publishJson({
    name,
    identifier: PIN_IDENTIFIER,
    title: record.removed ? 'CV unpinned' : `${name} · CV`,
    description: record.about.replace(/\s+/g, ' ').slice(0, 200),
    data: record,
  });
  try {
    localStorage.setItem(JUST_KEY, JSON.stringify({ name, record }));
  } catch {
    // A private window: the list shows it once it is in a block.
  }
}

/** Pins the account's CV, or changes what it says. Asks in Hub. */
export async function publishPin(name: string, address: string, about: string, before: Pin | null): Promise<PinnedCv> {
  const now = Date.now();
  const record: PinRecord = {
    schema: PIN_SCHEMA,
    address,
    about: cleanAbout(about),
    pinnedAt: before?.pinnedAt || now,
    updatedAt: now,
  };
  await publish(name, record);
  return pinOf(name, record);
}

/** Takes the account's CV off the list. Asks in Hub. */
export async function publishUnpin(name: string, address: string): Promise<void> {
  await publish(name, { schema: PIN_SCHEMA, address, about: '', pinnedAt: 0, updatedAt: Date.now(), removed: true });
}
