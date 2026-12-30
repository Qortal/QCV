/** Words for numbers and dates: "1,234", "3 Mar 2024", "Mar 2024", "2y". */

const DAY = 86_400_000;
const COUNT = new Intl.NumberFormat('en-GB');
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' });

export function formatCount(n: number): string {
  return COUNT.format(n);
}

export function formatDate(at: number): string {
  return DATE.format(at);
}

export function formatMonth(at: number): string {
  return MONTH.format(at);
}

/** "1 group", "1,234 groups". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

/** Calendar days since `at` (0 for today or later). */
export function daysSince(at: number, now = Date.now()): number {
  const a = new Date(at);
  const b = new Date(now);
  const from = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const to = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(0, Math.round((to - from) / DAY));
}

/** "today", "yesterday", "12 days ago", "5 months ago", "2 years ago". */
export function agoWords(at: number, now = Date.now()): string {
  const days = daysSince(at, now);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  if (days < 730) return `${Math.floor(days / 30.44)} months ago`;
  return `${Math.floor(days / 365.25)} years ago`;
}

/** "QdSnUy…rGWG". */
export function shortAddress(address: string): string {
  const a = address.trim();
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}
