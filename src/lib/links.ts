/** The links someone puts on their CV: Qortal ones open in Hub, web ones are copied (a Q-App can't open the web). */
export type CvLink = { title: string; url: string };

export const LINKS_MAX = 6;
export const LINK_TITLE_MAX = 60;
const URL_MAX = 300;

/** The link as it is kept, or null when it isn't one QCV can offer. "example.org" becomes "https://example.org/". */
export function cleanUrl(input: string): string | null {
  const text = input.trim();
  // eslint-disable-next-line no-control-regex
  if (!text || text.length > URL_MAX || /[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text.replace(/^qortal:\/\/.*/i, ''))) return null;
  if (/^qortal:\/\//i.test(text)) {
    // A Qortal name may have spaces in it.
    const rest = text.slice(9).replace(/^\/+/, '');
    // eslint-disable-next-line no-control-regex
    return rest && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(rest) ? `qortal://${rest}` : null;
  }
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/:]+:\d+/.test(text) ? text : `https://${text}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    // "https://known-site@other-site" reads as the first and goes to the second.
    if (url.username || url.password || !url.hostname.includes('.') || url.href.length > URL_MAX) return null;
    return url.href;
  } catch {
    return null;
  }
}

export type LinkFacts = {
  kind: 'qortal' | 'web';
  /** Where it goes, always shown under the title: a title can say anything. */
  place: string;
  /** The registered name whose avatar stands for it. */
  name: string;
};

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function linkFacts(url: string): LinkFacts {
  if (url.startsWith('qortal://')) {
    const [service = '', name = ''] = url.slice(9).split(/[?#]/)[0]!.split('/');
    const rest = decoded(url.slice(9).replace(/\/+$/, ''));
    // qortal://APP/<name>/… is shown from the name on; anything else as it is.
    const known = { APP: '', WEBSITE: 'Website ' }[service.toUpperCase()];
    const place = known !== undefined && name ? known + rest.slice(service.length + 1) : rest;
    return { kind: 'qortal', place, name: known !== undefined ? decoded(name) : '' };
  }
  return { kind: 'web', place: url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), name: '' };
}

export function cleanLinks(body: unknown): CvLink[] {
  if (!Array.isArray(body)) return [];
  const out: CvLink[] = [];
  for (const item of body as Partial<Record<keyof CvLink, unknown>>[]) {
    const url = typeof item?.url === 'string' ? cleanUrl(item.url) : null;
    if (!url || out.some((l) => l.url === url)) continue;
    const title = typeof item.title === 'string' ? item.title : '';
    out.push({
      url,
      title: title
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, LINK_TITLE_MAX),
    });
    if (out.length === LINKS_MAX) break;
  }
  return out;
}
