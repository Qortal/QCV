/**
 * Pinned CVs. An account pins its own by publishing one JSON resource under
 * its primary name: what it wrote about itself, its links, which pictures it
 * added (each an IMAGE resource of its own), and a saved copy of the CV so
 * that it opens without reading everything again. Unpinning publishes over it.
 * Anyone can read them; only the name's owner can write theirs.
 */
import { cleanChoices, type Choice } from './cv/experience';
import { packSnapshot, parseSnapshot, SITES_MAX, type Owns, type SavedCopy, type Snapshot } from './cv/snapshot';
import { jsonBase64, publish as publishAll, type Publish } from './hub';
import { PICTURE_SERVICE, pictureIdentifier, pictureOf, showOwnCopy } from './images';
import { cleanLinks, type CvLink } from './links';
import { cleanPictures, type CvPicture } from './pictures';
import { primaryName } from './names';
import { getJson, getList, mapSome } from './node';

/** Never change these: published pins are found and read by them. */
export const PIN_IDENTIFIER = 'qcv-cv';
const PIN_SCHEMA = 'qcv-pinned-cv-v1';

export const ABOUT_MAX = 1_000;
/** A node refuses JSON over 25,600 bytes. */
const RECORD_MAX = 25_000;

export type Pin = {
  address: string;
  /** What the account wrote about itself: plain text, '' when nothing. */
  about: string;
  links: CvLink[];
  pictures: CvPicture[];
  /** What it chose for its experience; null to leave that to QCV. */
  experience: Choice[] | null;
  /** The CV as it was when its owner last saved it; null for a pin without one. */
  saved: Snapshot | null;
  pinnedAt: number;
  updatedAt: number;
};

/** What its owner writes and chooses. */
export type PinContent = Pick<Pin, 'about' | 'links' | 'pictures' | 'experience' | 'saved'>;

/** A pin as read, or the mark that one was taken down. */
type PinRecord = Pin & { removed?: boolean };

/** A record as published. */
type Published = {
  schema: typeof PIN_SCHEMA;
  address: string;
  about: string;
  links?: CvLink[];
  pictures?: CvPicture[];
  experience?: { key: string; note?: string }[];
  snapshot?: SavedCopy;
  pinnedAt: number;
  updatedAt: number;
  removed?: true;
};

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
  const r = body as Partial<Record<keyof Published, unknown>> | null;
  if (!r || typeof r !== 'object' || r.schema !== PIN_SCHEMA || typeof r.address !== 'string') return null;
  const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  return {
    address: r.address,
    about: typeof r.about === 'string' ? cleanAbout(r.about) : '',
    links: cleanLinks(r.links),
    pictures: cleanPictures(r.pictures),
    experience: cleanChoices(r.experience),
    saved: parseSnapshot(r.snapshot),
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
  return {
    name,
    address: r.address,
    about: r.about,
    links: r.links,
    pictures: r.pictures,
    experience: r.experience,
    saved: r.saved,
    pinnedAt: r.pinnedAt || r.updatedAt,
    updatedAt: r.updatedAt,
  };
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

async function publish(name: string, record: Published, pictures: readonly Publish[] = []): Promise<void> {
  // The pictures first: the record names them.
  await publishAll([
    ...pictures,
    {
      name,
      service: 'JSON',
      identifier: PIN_IDENTIFIER,
      title: record.removed ? 'CV unpinned' : `${name} · CV`,
      description: record.about.replace(/\s+/g, ' ').slice(0, 200),
      data64: jsonBase64(record),
    },
  ]);
  try {
    localStorage.setItem(JUST_KEY, JSON.stringify({ name, record }));
  } catch {
    // A private window: the list shows it once it is in a block.
  }
}

const bytesOf = (record: Published) => new TextEncoder().encode(JSON.stringify(record)).length;

/** The record to publish. Someone with a great many sites has the last of them left out of the saved copy, to fit. */
export function recordOf(
  name: string,
  address: string,
  content: PinContent,
  times: Pick<Pin, 'pinnedAt' | 'updatedAt'>,
  owns: Owns,
): Published {
  const links = cleanLinks(content.links);
  const pictures = cleanPictures(content.pictures);
  const experience = cleanChoices(content.experience);
  const base: Published = {
    schema: PIN_SCHEMA,
    address,
    about: cleanAbout(content.about),
    ...(links.length ? { links } : {}),
    ...(pictures.length ? { pictures } : {}),
    ...(experience ? { experience: experience.map(({ key, note }) => (note ? { key, note } : { key })) } : {}),
    ...times,
  };
  if (!content.saved) return base;
  const chosen = new Set(experience?.map((c) => c.key));
  for (const sites of [SITES_MAX, 20, 0]) {
    const record = { ...base, snapshot: packSnapshot(content.saved, name, owns, sites, chosen) };
    if (bytesOf(record) <= RECORD_MAX) return record;
  }
  return base;
}

/** A picture to publish with the pin: its slot, and the picture as a data URL. */
export type NewPicture = { slot: number; dataUrl: string };

/**
 * Pins the account's CV, or changes what is on it. Asks in Hub, once for all
 * of it. `owns`: the groups and names it owns, when they were just read.
 */
export async function publishPin(
  name: string,
  address: string,
  content: PinContent,
  before: Pin | null,
  added: readonly NewPicture[] = [],
  owns: Owns = { groups: null, names: null },
): Promise<PinnedCv> {
  const now = Date.now();
  const pictures = content.pictures.map((p) => (added.some((a) => a.slot === p.slot) ? { ...p, at: now } : p));
  const record = recordOf(
    name,
    address,
    { ...content, pictures },
    { pinnedAt: before?.pinnedAt || now, updatedAt: now },
    owns,
  );
  await publish(
    name,
    record,
    added.map(({ slot, dataUrl }) => {
      const type = /^data:image\/(\w+)/.exec(dataUrl)?.[1] ?? 'webp';
      return {
        name,
        service: PICTURE_SERVICE,
        identifier: pictureIdentifier(slot),
        title: `${name} · CV picture ${slot}`,
        description: pictures.find((p) => p.slot === slot)?.text ?? '',
        data64: dataUrl.slice(dataUrl.indexOf(',') + 1),
        filename: `${pictureIdentifier(slot)}.${type}`,
      };
    }),
  );
  for (const { slot, dataUrl } of added) showOwnCopy(pictureOf(name, slot, now), dataUrl);
  return pinOf(name, parseRecord(record)!);
}

/** Takes the account's CV off the list. Asks in Hub. */
export async function publishUnpin(name: string, address: string): Promise<void> {
  await publish(name, { schema: PIN_SCHEMA, address, about: '', pinnedAt: 0, updatedAt: Date.now(), removed: true });
}
