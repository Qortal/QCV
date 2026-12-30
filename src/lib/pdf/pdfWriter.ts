/**
 * A small PDF writer, no dependencies: A4 pages, each one picture (a JPEG
 * over the whole page) with the page's text written invisibly on top of it,
 * so the text can be selected, copied and searched while the picture is what
 * shows. The text uses Helvetica, a font every PDF reader has, with the
 * WinAnsi character set; a character outside it is written as "?" (only in
 * the invisible layer: the picture shows it as it was).
 */

/** A4 in points. */
export const A4_PT = { width: 595.28, height: 841.89 } as const;

/** A line of text on a page, in points from the page's top left. */
export type PdfTextRun = {
  text: string;
  /** Left edge. */
  x: number;
  /** The baseline. */
  baseline: number;
  /** The width it covers in the picture: the text is stretched to fit it. */
  width: number;
  /** Font size. */
  size: number;
};

export type PdfPage = {
  /** The page's picture, a baseline JPEG (what canvas.toBlob gives). */
  jpeg: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  text: readonly PdfTextRun[];
};

export type PdfInfo = {
  title: string;
  subject?: string;
  created?: Date;
};

// Helvetica's widths (per 1000 of the font size) for the characters 32–126.
// prettier-ignore
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/** The WinAnsi codes 128–159 (Windows-1252), by character. */
const CP1252: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88,
  '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93,
  '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b,
  'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

/** Widths of the WinAnsi codes above 126 that aren't a letter with an accent. */
const WIDE: Record<number, number> = {
  0x80: 556, 0x85: 1000, 0x89: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350,
  0x96: 556, 0x97: 1000, 0x99: 1000, 0xa0: 278, 0xa9: 737, 0xae: 737, 0xb0: 400, 0xb7: 278,
  0xd7: 584,
};

/** A character's WinAnsi code, "?" when it has none. */
function winAnsi(ch: string): number {
  const c = ch.codePointAt(0) ?? 0x3f;
  if (c >= 0x20 && c <= 0x7e) return c;
  if (c >= 0xa0 && c <= 0xff) return c;
  if (c === 0x2007 || c === 0x2009 || c === 0x200a || c === 0x202f) return 0x20;
  if (c === 0x2212) return 0x2d;
  return CP1252[ch] ?? 0x3f;
}

/** Helvetica's width of a character (per 1000), an accented letter as its plain letter. */
function charWidth(ch: string, code: number): number {
  if (code >= 32 && code <= 126) return HELVETICA[code - 32]!;
  const wide = WIDE[code];
  if (wide) return wide;
  const base = ch.normalize('NFD').charCodeAt(0);
  if (base >= 32 && base <= 126) return HELVETICA[base - 32]!;
  return 556;
}

/** A PDF string of WinAnsi bytes: `(text)` with ( ) \ escaped and the rest of the bytes in octal. */
function pdfString(codes: readonly number[]): string {
  let out = '(';
  for (const b of codes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) out += `\\${String.fromCharCode(b)}`;
    else if (b < 0x20 || b > 0x7e) out += `\\${b.toString(8).padStart(3, '0')}`;
    else out += String.fromCharCode(b);
  }
  return `${out})`;
}

/** Any text for the document's info (title …): UTF-16BE in hex, which every reader takes. */
function pdfTextString(text: string): string {
  let hex = '<FEFF';
  for (let i = 0; i < text.length; i++) hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `${hex}>`;
}

function num(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

function pdfDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `(D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(
    d.getUTCMinutes(),
  )}${p(d.getUTCSeconds())}Z)`;
}

/** The invisible text of one page (text render mode 3: neither filled nor stroked). */
function textLayer(runs: readonly PdfTextRun[]): string {
  const lines: string[] = [];
  for (const run of runs) {
    const chars = Array.from(run.text.replace(/\s+/g, ' '));
    if (!run.text.trim() || run.size <= 0 || run.width <= 0) continue;
    const codes = chars.map(winAnsi);
    let natural = 0;
    chars.forEach((ch, i) => {
      natural += charWidth(ch, codes[i]!);
    });
    natural = (natural * run.size) / 1000;
    if (natural <= 0) continue;
    // Stretch the line so it covers what the picture shows (selection lines up with it).
    const scale = Math.min(500, Math.max(10, (run.width / natural) * 100));
    lines.push(
      `/F1 ${num(run.size)} Tf ${num(scale)} Tz 1 0 0 1 ${num(run.x)} ${num(A4_PT.height - run.baseline)} Tm ${pdfString(codes)} Tj`,
    );
  }
  return lines.length ? `BT\n3 Tr\n${lines.join('\n')}\nET\n` : '';
}

/** The PDF: one A4 page per picture, its text selectable. */
export function buildPdf(pages: readonly PdfPage[], info: PdfInfo): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const write = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string) => {
    offsets[id] = length;
    write(`${id} 0 obj\n${body}\nendobj\n`);
  };
  const streamObject = (id: number, dict: string, data: Uint8Array) => {
    offsets[id] = length;
    write(`${id} 0 obj\n<< ${dict} /Length ${data.length} >>\nstream\n`);
    write(data);
    write('\nendstream\nendobj\n');
  };

  // Objects: 1 catalog, 2 pages, 3 the font, 4 the info; then per page its page, picture and contents.
  const pageId = (i: number) => 5 + i * 3;
  write('%PDF-1.4\n%âãÏÓ\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>');
  object(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  object(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const infoParts = [`/Title ${pdfTextString(info.title)}`, `/CreationDate ${pdfDate(info.created ?? new Date())}`];
  if (info.subject) infoParts.push(`/Subject ${pdfTextString(info.subject)}`);
  object(4, `<< ${infoParts.join(' ')} >>`);

  pages.forEach((page, i) => {
    const id = pageId(i);
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(A4_PT.width)} ${num(A4_PT.height)}] ` +
        `/Resources << /XObject << /Im0 ${id + 1} 0 R >> /Font << /F1 3 0 R >> >> /Contents ${id + 2} 0 R >>`,
    );
    streamObject(
      id + 1,
      `/Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} ` +
        '/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',
      page.jpeg,
    );
    const contents = `q\n${num(A4_PT.width)} 0 0 ${num(A4_PT.height)} 0 0 cm\n/Im0 Do\nQ\n${textLayer(page.text)}`;
    streamObject(id + 2, '', encoder.encode(contents));
  });

  const count = 5 + pages.length * 3;
  const xrefAt = length;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  write(xref);
  write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}
