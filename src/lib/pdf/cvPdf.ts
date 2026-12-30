import { formatDate } from '../format';
import { NOTHING } from '../images';
import { currentTheme } from '../theme';
import { A4_PT, buildPdf, type PdfPage, type PdfTextRun } from './pdfWriter';

/**
 * Makes the PDF of a CV.
 *
 * The CV's page is copied into a hidden frame with the theme in use (the app's
 * own styles, laid out A4 wide, nothing moving) and without what only works on
 * screen. That copy is drawn to a canvas through an SVG picture, so the browser
 * renders it as it lays it out (Inter embedded), then cut into A4 pages: the
 * head on the first, then each column breaking between its own lines and
 * blocks. The PDF has the page pictures with their text written invisibly on
 * top (selectable and searchable).
 */

/** A4 at 96 px per inch: the copy is laid out this wide. */
const PAGE_W = 794;
const PT_PER_PX = A4_PT.width / PAGE_W;
const PAGE_H = A4_PT.height / PT_PER_PX;
/** Device pixels per CSS pixel in the page pictures (192 dpi). */
const SCALE = 2;
const JPEG_QUALITY = 0.9;
/** Room above the copy on the pages after the first. */
const TOP_GAP = 40;
/** Room below it on every page, for the footer. */
const FOOT_GAP = 56;
/** Inter's descent (part of the em below the baseline): where a line's baseline sits in its box. */
const INTER_DESCENT = 0.2415;

/** Left out of the PDF: what only works on screen. */
const LEAVE_OUT = [
  '.cv-actions',
  '.cv-contact button',
  '.link-card > .icon',
  '.cv-ink',
  '.cv-failed',
  '.cv-show',
  '.cv-work-item > .icon',
  '.cv-screen',
  '.chart-tip',
  '.visually-hidden',
].join(', ');

/** Kept on one page (a page never ends inside one). Each line of text is kept whole too. */
const KEEP_WHOLE = [
  'img',
  '.cv-photo',
  '.cv-section-title',
  '.cv-end-title',
  '.cv-tl-year',
  '.cv-tl-item',
  '.cv-work > li',
  '.cv-skill',
  '.cv-links > li',
  '.cv-pictures',
  '.cv-group',
  '.web',
  '.chart',
].join(', ');

/** A section title takes at least this much of what follows it to its page. */
const KEEP_WITH_TITLE = 56;

export type CvPdfMeta = {
  /** The account's name (or short address), for the title, the footer and the file name. */
  label: string;
  address: string;
  /** When the saved copy on show was read; null for a CV read just now. */
  savedAt?: number | null;
  now?: Date;
};

/** Makes the PDF of the CV page `paper` (the CV's `.cv-paper`, fully loaded). */
export async function makeCvPdf(paper: HTMLElement, meta: CvPdfMeta): Promise<Blob> {
  const frame = await openPrintFrame();
  try {
    const copy = printCopy(paper, frame.doc);
    frame.doc.body.appendChild(copy);
    await settle(copy, frame.doc);
    const layout = measure(copy, frame.win);
        const plan = planPages(layout);
    const day = meta.savedAt ? `saved ${formatDate(meta.savedAt)}` : formatDate((meta.now ?? new Date()).getTime());
    const colors = {
      page: frame.win.getComputedStyle(copy).backgroundColor,
      footer: frame.win.getComputedStyle(frame.doc.documentElement).getPropertyValue('--qp-text-secondary').trim(),
    };
    const label = meta.label.length > 60 ? `${meta.label.slice(0, 59)}…` : meta.label;
    const canvas = await drawCopy(copy, frame.win, layout.height, colors.page);
    // The footer is drawn here, not in the frame: a canvas doesn't wait for a font.
    await within(document.fonts.load('500 20px Inter'), 5_000);
    const pages = await pagePictures(canvas, layout, plan, colors, (i, n) => ({
      left: `${label} · from public Qortal data · ${day}`,
      right: `${i + 1} / ${n}`,
    }));
    return buildPdf(pages, { title: `${meta.label} · CV`, subject: `Qortal account ${meta.address}`, created: meta.now });
  } finally {
    frame.remove();
  }
}

/** "Alice CV.pdf", without the characters file systems refuse. */
export function cvPdfFilename(label: string): string {
  const safe = label
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80)
    .trim();
  return `${safe || 'Qortal account'} CV.pdf`;
}

// ---------------------------------------------------------------------------
// The copy, in a hidden frame

type PrintFrame = { doc: Document; win: Window; remove: () => void };

/** A same-origin frame, wide enough that no narrow-screen rule applies, with the app's styles and the theme in use. */
async function openPrintFrame(): Promise<PrintFrame> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.cssText =
    'position:fixed;left:-20000px;top:0;width:1280px;height:960px;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(iframe);
  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    iframe.remove();
    throw new Error('Could not lay out the PDF.');
  }
  // Standards mode, not the blank frame's quirks mode.
  doc.open();
  doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');
  doc.close();

  const root = doc.documentElement;
  root.setAttribute('data-ui-theme', 'hub30');
  root.setAttribute('data-theme', currentTheme());
  root.style.colorScheme = currentTheme();
  doc.body.style.margin = '0';

  const base = document.querySelector('base');
  if (base) {
    const copy = doc.createElement('base');
    copy.href = base.href;
    doc.head.appendChild(copy);
  }
  // The app's styles as loaded now, in order (the CV's own chunk included).
  const loads: Promise<void>[] = [];
  for (const node of Array.from(document.querySelectorAll('link[rel~="stylesheet"], style'))) {
    if (node instanceof HTMLLinkElement) {
      if (!node.href || node.disabled) continue;
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = node.href;
      if (node.media) link.media = node.media;
      loads.push(
        new Promise<void>((done) => {
          link.onload = () => done();
          link.onerror = () => done();
        }),
      );
      doc.head.appendChild(link);
    } else if (node instanceof HTMLStyleElement) {
      const style = doc.createElement('style');
      style.textContent = node.textContent;
      if (node.media) style.media = node.media;
      doc.head.appendChild(style);
    }
  }
  await Promise.all(loads);
  return { doc, win, remove: () => iframe.remove() };
}

/** The CV page for print: still, and without the screen's own parts. */
function printCopy(paper: HTMLElement, doc: Document): HTMLElement {
  const copy = doc.importNode(paper, true);
  copy.classList.add('cv-print');
  copy.removeAttribute('aria-busy');
  // A part that couldn't be read, or was left out, goes with its heading.
  copy.querySelectorAll('.cv-unread').forEach((el) => (el.closest('.cv-section') ?? el).remove());
  copy.querySelectorAll('.cv-section[hidden]').forEach((el) => el.remove());
  copy.querySelectorAll(LEAVE_OUT).forEach((el) => el.remove());
  copy.querySelectorAll('.cv-photo').forEach((el) => el.classList.remove('is-loading'));
  // The app's pictures load lazily, and a lazy picture in a frame off the screen never loads.
  copy.querySelectorAll('img').forEach((img) => {
    img.loading = 'eager';
  });
  return copy;
}

/** Waits for the copy's fonts, and a little for its pictures (their sizes are set by the styles). */
async function settle(copy: HTMLElement, doc: Document): Promise<void> {
  copy.getBoundingClientRect();
  await within(Promise.all(['400', '500', '600', '700'].map((w) => doc.fonts.load(`${w} 16px Inter`))), 10_000);
  await within(doc.fonts.ready, 5_000);
  await within(Promise.all(Array.from(copy.querySelectorAll('img'), (img) => img.decode())), 5_000);
}

/**
 * Waits for `promise`, but no longer than `ms`, and never fails. A page in the
 * background may never finish some of these (a hidden Hub tab, say).
 */
function within(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((done) => {
    const timer = window.setTimeout(done, ms);
    const end = () => {
      window.clearTimeout(timer);
      done();
    };
    promise.then(end, end);
  });
}

// ---------------------------------------------------------------------------
// Where things are

/** A line of text in the copy (CSS px from the copy's top left). */
type Line = { text: string; left: number; top: number; right: number; bottom: number; size: number };
/** Something a page must not end inside. */
type Span = { top: number; bottom: number; left: number; right: number };
/** A column below the head, by its left and right edges. */
type Column = { left: number; right: number };

type Layout = {
  height: number;
  /** Where the columns start: the head above them is on the first page only. */
  colsTop: number;
  columns: Column[];
  /** The details column's right edge: it is tinted, with a line down its right side. */
  aside: number | null;
  lines: Line[];
  whole: Span[];
};

function measure(copy: HTMLElement, win: Window): Layout {
  const box = copy.getBoundingClientRect();
  const width = Math.round(box.width);
  const height = Math.ceil(box.height);
  const lines = textLines(copy, win, box);
  const whole: Span[] = lines.map((l) => ({ top: l.top, bottom: l.bottom, left: l.left, right: l.right }));
  copy.querySelectorAll(KEEP_WHOLE).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height <= 0) return;
    const extra = el.matches('.cv-section-title, .cv-end-title, .cv-tl-year') ? KEEP_WITH_TITLE : 0;
    whole.push({
      top: r.top - box.top,
      bottom: Math.min(height, r.bottom - box.top + extra),
      left: r.left - box.left,
      right: r.right - box.left,
    });
  });
  // The two columns flow on their own, each breaking where it can.
  const cols = copy.querySelector('.cv-cols');
  const aside = copy.querySelector('.cv-aside');
  if (cols && aside) {
    const split = Math.round(aside.getBoundingClientRect().right - box.left);
    if (split > 0 && split < width) {
      return {
        height,
        colsTop: cols.getBoundingClientRect().top - box.top,
        columns: [
          { left: 0, right: split },
          { left: split, right: width },
        ],
        aside: split,
        lines,
        whole,
      };
    }
  }
  return { height, colsTop: 0, columns: [{ left: 0, right: width }], aside: null, lines, whole };
}

/** Every line of visible text, split where the text wraps, as it is laid out. */
function textLines(root: HTMLElement, win: Window, origin: DOMRect): Line[] {
  const doc = root.ownerDocument;
  const lines: Line[] = [];
  const range = doc.createRange();
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const data = text.data;
    if (!data.trim() || !text.parentElement) continue;
    const cs = win.getComputedStyle(text.parentElement);
    if (cs.visibility !== 'visible' || cs.opacity === '0') continue;
    const size = parseFloat(cs.fontSize) || 14;
    const upper = cs.textTransform === 'uppercase';
    let cur: (Line & { start: number }) | null = null;
    const close = (end: number) => {
      if (!cur) return;
      // Spaces kept: the box measured includes them, and a reader needs them between pieces of text.
      // Word joiners only say where a line can't break.
      let words = data.slice(cur.start, end).replace(/\u2060/g, '').replace(/\s+/g, ' ');
      if (upper) words = words.toUpperCase();
      if (words.trim()) lines.push({ text: words, left: cur.left, top: cur.top, right: cur.right, bottom: cur.bottom, size });
      cur = null;
    };
    for (let i = 0; i < data.length; ) {
      const step = (data.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
      range.setStart(text, i);
      range.setEnd(text, i + step);
      const r = range.getBoundingClientRect();
      if (r.height > 0 && r.width > 0) {
        const top = r.top - origin.top;
        const left = r.left - origin.left;
        if (cur && Math.abs(top - cur.top) < size * 0.4 && left >= cur.right - size * 0.3) {
          cur.right = Math.max(cur.right, r.right - origin.left);
          cur.bottom = Math.max(cur.bottom, r.bottom - origin.top);
        } else {
          close(i);
          cur = {
            start: i,
            text: '',
            left,
            top,
            right: r.right - origin.left,
            bottom: r.bottom - origin.top,
            size,
          };
        }
      }
      i += step;
    }
    close(data.length);
  }
  return lines;
}

/** A page: where its columns start on it, and the part of each column it shows (copy y, from–to). */
type PagePlan = { top: number; parts: Array<{ from: number; to: number }> };

/** The pages: the head on the first, then each column broken between lines and blocks, never through one. */
function planPages(layout: Layout): PagePlan[] {
  const { colsTop, columns, whole } = layout;
  const spans = columns.map((c) =>
    whole.filter((s) => s.bottom > colsTop + 0.5 && s.left < c.right - 0.5 && s.right > c.left + 0.5),
  );
  // Where each column's content ends: its empty bottom edge gets no page of its own.
  const ends = spans.map((list) => list.reduce((end, s) => Math.max(end, s.bottom), colsTop));
  const at = columns.map(() => colsTop);
  const pages: PagePlan[] = [];
  do {
    const top = pages.length === 0 ? colsTop : TOP_GAP;
    // (A head taller than a page would leave no room: then its columns start lower anyway.)
    const room = Math.max(PAGE_H - FOOT_GAP - top, PAGE_H / 4);
    const parts = columns.map((_, i) => {
      const from = at[i]!;
      const end = ends[i]!;
      if (from >= end - 0.5) return { from, to: from };
      const to = from + room >= end ? end : safeCut(from, from + room, spans[i]!);
      at[i] = to;
      return { from, to };
    });
    pages.push({ top, parts });
  } while (pages.length < 40 && at.some((y, i) => y < ends[i]! - 0.5));
  return pages;
}

/** The lowest place at or above `limit` that cuts through nothing (a block taller than a page is cut). */
function safeCut(start: number, limit: number, whole: readonly Span[]): number {
  let y = limit;
  for (let guard = 0; guard < 1000; guard++) {
    const through = whole.find((s) => s.top < y - 0.5 && s.bottom > y + 0.5);
    if (!through) return Math.floor(y);
    if (through.top <= start + 24) return limit;
    y = through.top;
  }
  return limit;
}

// ---------------------------------------------------------------------------
// The picture

/** The copy drawn at SCALE: its computed styles written onto a clone, shown as an SVG picture. */
async function drawCopy(copy: HTMLElement, win: Window, height: number, page: string): Promise<HTMLCanvasElement> {
  const target = copy.cloneNode(true) as HTMLElement;
  const pseudo: string[] = [];
  const withUrls: Element[] = [];
  let next = 0;
  const inline = (from: Element, to: Element) => {
    const cs = win.getComputedStyle(from);
    const css = declarations(cs) + keepLines(from, to, cs);
    to.setAttribute('style', css);
    if (css.includes('url(')) withUrls.push(to);
    if (from.namespaceURI !== SVG_NS) {
      for (const which of ['::before', '::after'] as const) {
        const ps = win.getComputedStyle(from, which);
        const content = ps.getPropertyValue('content');
        if (!content || content === 'none' || content === 'normal') continue;
        const name = `pdf-p${next++}`;
        to.classList.add(name);
        pseudo.push(`.${name}${which}{${declarations(ps)}}`);
      }
    }
    for (let i = 0; i < from.children.length; i++) {
      const child = to.children[i];
      if (child) inline(from.children[i]!, child);
    }
  };
  inline(copy, target);
  target.style.margin = '0';

  // An SVG picture can't load anything: pictures and fonts go in as data.
  const fromImgs = copy.querySelectorAll('img');
  await Promise.all(
    Array.from(target.querySelectorAll('img'), async (img, i) => {
      const from = fromImgs[i];
      const src = from?.currentSrc || from?.src || '';
      for (const attr of ['srcset', 'sizes', 'loading', 'decoding']) img.removeAttribute(attr);
      img.setAttribute('alt', '');
      if (!src || src.startsWith('data:')) return;
      // A picture the node doesn't have shows its stand-in, as on the screen.
      const missing = from?.dataset.stand ?? NOTHING;
      img.setAttribute('src', await dataUrl(src).catch(() => missing));
    }),
  );
  await Promise.all(
    withUrls.map(async (el) => {
      el.setAttribute('style', await inlineUrls(el.getAttribute('style') ?? ''));
    }),
  );
  const pseudoCss = await inlineUrls(pseudo.join(''));
  const css = `${await embeddedFonts()}${pseudoCss}`.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  const width = PAGE_W;
  const body = new XMLSerializer().serializeToString(target);
  const svg =
    `<svg xmlns="${SVG_NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<foreignObject x="0" y="0" width="${width}" height="${height}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden;background:${page}">` +
    `<style>${css}</style>${body}</div></foreignObject></svg>`;

  // A data: URL, not a blob: one: Chrome won't let a canvas give up a foreignObject picture from a blob: URL.
  const picture = new Image();
  const source = await blobDataUrl(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise<void>((resolve, reject) => {
    picture.onload = () => resolve();
    picture.onerror = () => reject(new Error('Could not draw the PDF.'));
    picture.src = source;
  });
  // decode() also waits for the picture's fonts; a page in the background may never run it.
  await within(picture.decode(), 3_000);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * SCALE);
  canvas.height = Math.round(height * SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not draw the PDF.');
  ctx.fillStyle = page;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Text keeps the lines it had in the frame. The picture lays text out a hair
 * wider or narrower than the frame does (the screen's pixel density changes
 * the frame's text a little), and a box that fits its text exactly would then
 * wrap it or end it with "…". So text on one line stays on one line, text on
 * several lines breaks where it broke, and text shown whole isn't cut short.
 * Returns the declarations to add; may put line breaks into `to`.
 */
function keepLines(from: Element, to: Element, cs: CSSStyleDeclaration): string {
  let extra = '';
  if (cs.getPropertyValue('text-overflow') === 'ellipsis' && from.scrollWidth <= from.clientWidth) {
    extra += 'text-overflow:clip;';
  }
  const texts = Array.from(from.childNodes).filter(
    (n): n is Text => n.nodeType === Node.TEXT_NODE && Boolean(n.nodeValue?.trim()),
  );
  if (texts.length === 0) return extra;
  const keep = /^(pre|pre-wrap|break-spaces)$/.test(cs.getPropertyValue('white-space')) ? 'pre' : 'nowrap';
  const range = from.ownerDocument.createRange();
  range.selectNodeContents(from);
  const tops = Array.from(range.getClientRects())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => r.top);
  if (tops.length === 0) return extra;
  const size = parseFloat(cs.getPropertyValue('font-size')) || 14;
  if (Math.max(...tops) - Math.min(...tops) < size * 0.5) return `${extra}white-space:${keep};`;

  // Several lines: only a lone text can be broken where it broke. (The copy is
  // the frame's, so its nodes fail `instanceof` with this window's classes.)
  const only = texts[0]!;
  const twin = to.firstChild;
  if (from.childNodes.length !== 1 || !twin || twin.nodeType !== Node.TEXT_NODE) return extra;
  const data = only.data;
  const starts: number[] = [];
  let lastTop: number | null = null;
  for (let i = 0; i < data.length; ) {
    const step = (data.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
    range.setStart(only, i);
    range.setEnd(only, i + step);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && !/\s/.test(data[i]!)) {
      if (lastTop !== null && r.top - lastTop > size * 0.5) starts.push(i);
      lastTop = r.top;
    }
    i += step;
  }
  if (starts.length === 0) return `${extra}white-space:${keep};`;
  const doc = to.ownerDocument;
  const parts: Node[] = [];
  let at = 0;
  for (const start of [...starts, data.length]) {
    const piece = data.slice(at, start);
    parts.push(doc.createTextNode(keep === 'pre' ? piece.replace(/[ \t]+$/, '') : piece));
    if (start < data.length) parts.push(doc.createElement('br'));
    at = start;
  }
  twin.replaceWith(...parts);
  return `${extra}white-space:${keep};`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Every computed property but the custom ones (their values are already resolved in the rest). */
function declarations(cs: CSSStyleDeclaration): string {
  let out = '';
  for (let i = 0; i < cs.length; i++) {
    const name = cs.item(i);
    if (name.startsWith('--')) continue;
    out += `${name}:${cs.getPropertyValue(name)};`;
  }
  return out;
}

const urlData = new Map<string, Promise<string>>();

/** url("…") in CSS text, each file as data. */
async function inlineUrls(css: string): Promise<string> {
  const found = new Set<string>();
  for (const m of css.matchAll(/url\("([^"]+)"\)/g)) if (!m[1]!.startsWith('data:')) found.add(m[1]!);
  let out = css;
  for (const url of found) {
    let data = urlData.get(url);
    if (!data) {
      data = dataUrl(url).catch(() => NOTHING);
      urlData.set(url, data);
    }
    out = out.split(`url("${url}")`).join(`url("${await data}")`);
  }
  return out;
}

let fontCss: Promise<string> | null = null;

/** The app's Inter faces as CSS with the fonts in it. */
function embeddedFonts(): Promise<string> {
  fontCss ??= (async () => {
    const faces: string[] = [];
    const seen = new Set<string>();
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        if (rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim() !== 'Inter') continue;
        const src = /url\((["']?)([^"')]+)\1\)/.exec(rule.style.getPropertyValue('src'));
        if (!src) continue;
        const weight = rule.style.getPropertyValue('font-weight') || '400';
        const style = rule.style.getPropertyValue('font-style') || 'normal';
        if (seen.has(`${weight} ${style}`)) continue;
        seen.add(`${weight} ${style}`);
        try {
          const data = await dataUrl(new URL(src[2]!, sheet.href ?? document.baseURI).href);
          faces.push(`@font-face{font-family:'Inter';font-style:${style};font-weight:${weight};src:url("${data}") format('woff2');}`);
        } catch {
          // Without this face the picture uses another font for it.
        }
      }
    }
    if (faces.length === 0) fontCss = null;
    return faces.join('');
  })();
  return fontCss;
}

async function dataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  return blobDataUrl(await res.blob());
}

function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read a file.'));
    reader.readAsDataURL(blob);
  });
}

// ---------------------------------------------------------------------------
// The pages

async function pagePictures(
  canvas: HTMLCanvasElement,
  layout: Layout,
  plan: readonly PagePlan[],
  colors: { page: string; footer: string },
  footer: (index: number, count: number) => { left: string; right: string },
): Promise<PdfPage[]> {
  const width = Math.round(PAGE_W * SCALE);
  const height = Math.round(PAGE_H * SCALE);
  const px = (v: number) => Math.round(v * SCALE);
  const bottom = PAGE_H - FOOT_GAP;
  const band = bandColors(canvas, layout);
  const pages: PdfPage[] = [];
  for (let i = 0; i < plan.length; i++) {
    const { top, parts } = plan[i]!;
    const page = document.createElement('canvas');
    page.width = width;
    page.height = height;
    const ctx = page.getContext('2d');
    if (!ctx) throw new Error('Could not draw the PDF.');
    ctx.fillStyle = colors.page;
    ctx.fillRect(0, 0, width, height);
    if (i === 0 && layout.colsTop > 0) {
      const sh = Math.min(px(layout.colsTop), canvas.height);
      ctx.drawImage(canvas, 0, 0, width, sh, 0, 0, width, sh);
    }
    // The details column runs down every page, tinted, with its line.
    if (band && layout.aside !== null) {
      const from = i === 0 ? layout.colsTop : 0;
      ctx.fillStyle = band.tint;
      ctx.fillRect(0, px(from), px(layout.aside), px(bottom) - px(from));
      ctx.fillStyle = band.line;
      ctx.fillRect(px(layout.aside) - px(1), px(from), px(1), px(bottom) - px(from));
    }
    layout.columns.forEach((col, c) => {
      const part = parts[c];
      if (!part || part.to <= part.from) return;
      const sx = px(col.left);
      const sw = px(col.right) - sx;
      const sy = px(part.from);
      const sh = Math.min(px(part.to) - sy, canvas.height - sy);
      if (sh > 0) ctx.drawImage(canvas, sx, sy, sw, sh, sx, px(top), sw, sh);
    });

    // The text, invisible over the picture: the head's on the first page, a column's where its part is.
    const text: PdfTextRun[] = [];
    for (const l of layout.lines) {
      let shift: number | null = null;
      if (l.top < layout.colsTop - 0.5) {
        if (i === 0) shift = 0;
      } else {
        const c = layout.columns.findIndex((col) => l.left >= col.left - 0.5 && l.left < col.right - 0.5);
        const part = c >= 0 ? parts[c] : undefined;
        if (part && l.top >= part.from - 0.5 && l.top < part.to - 0.5) shift = top - part.from;
      }
      if (shift === null) continue;
      text.push({
        text: l.text,
        x: l.left * PT_PER_PX,
        baseline: (l.bottom - l.size * INTER_DESCENT + shift) * PT_PER_PX,
        width: (l.right - l.left) * PT_PER_PX,
        size: l.size * PT_PER_PX,
      });
    }

    // The footer: what this is and the page number.
    const words = footer(i, plan.length);
    const size = 10;
    const baseline = PAGE_H - 24;
    ctx.font = `500 ${size * SCALE}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = colors.footer;
    ctx.textBaseline = 'alphabetic';
    const leftWidth = ctx.measureText(words.left).width / SCALE;
    const rightWidth = ctx.measureText(words.right).width / SCALE;
    ctx.textAlign = 'left';
    ctx.fillText(words.left, 40 * SCALE, baseline * SCALE);
    ctx.textAlign = 'right';
    ctx.fillText(words.right, (PAGE_W - 40) * SCALE, baseline * SCALE);
    text.push(
      { text: words.left, x: 40 * PT_PER_PX, baseline: baseline * PT_PER_PX, width: leftWidth * PT_PER_PX, size: size * PT_PER_PX },
      {
        text: words.right,
        x: (PAGE_W - 40 - rightWidth) * PT_PER_PX,
        baseline: baseline * PT_PER_PX,
        width: rightWidth * PT_PER_PX,
        size: size * PT_PER_PX,
      },
    );

    pages.push({ jpeg: await toJpeg(page), pixelWidth: width, pixelHeight: height, text });
  }
  return pages;
}

/** The details column's tint and line colours, read off the picture (an empty spot in its padding). */
function bandColors(canvas: HTMLCanvasElement, layout: Layout): { tint: string; line: string } | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || layout.aside === null) return null;
  const y = Math.round((layout.colsTop + 8) * SCALE);
  const at = (x: number) => {
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    return `rgb(${r} ${g} ${b})`;
  };
  return { tint: at(Math.round(6 * SCALE)), line: at(Math.round(layout.aside * SCALE) - 1) };
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not draw the PDF.'));
          return;
        }
        blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}
