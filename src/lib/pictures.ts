/** The pictures someone puts on their CV: up to three, each its own QDN image, made smaller before it is published. */
export type CvPicture = {
  slot: number;
  /** When it was published. */
  at: number;
  /** What it shows, in its owner's words. */
  text: string;
};

export const PICTURE_SLOTS = [1, 2, 3] as const;
export const PICTURE_TEXT_MAX = 120;

const LONGEST_SIDE = 1_600;
const BIGGEST_FILE = 40 * 1024 * 1024;
/** Small enough that a node far away has it soon. */
const TARGET_BYTES = 450 * 1024;

export function cleanPictures(body: unknown): CvPicture[] {
  if (!Array.isArray(body)) return [];
  const out: CvPicture[] = [];
  for (const slot of PICTURE_SLOTS) {
    const p = (body as Partial<Record<keyof CvPicture, unknown>>[]).find((x) => x?.slot === slot);
    if (!p || typeof p.at !== 'number' || !Number.isFinite(p.at) || p.at <= 0) continue;
    out.push({ slot, at: Math.floor(p.at), text: cleanPictureText(typeof p.text === 'string' ? p.text : '') });
  }
  return out;
}

export function cleanPictureText(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PICTURE_TEXT_MAX);
}

/**
 * The file as a WebP data URL, drawn afresh: smaller, and without what a
 * camera writes into a photo (such as where it was taken).
 */
export async function readPicture(file: File): Promise<string> {
  if (file.size > BIGGEST_FILE) throw new Error('That picture is larger than 40 MB. Choose a smaller one.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That file isn’t a picture QCV can read. Try a JPEG, PNG or WebP.');
  }
  try {
    let scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
    let url = '';
    for (const quality of [0.84, 0.74, 0.64, 0.6]) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Couldn’t read that picture.');
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      url = canvas.toDataURL('image/webp', quality);
      // Four characters for every three bytes.
      if (url.length * 0.75 <= TARGET_BYTES) break;
      scale *= 0.85;
    }
    return url;
  } finally {
    bitmap.close();
  }
}
