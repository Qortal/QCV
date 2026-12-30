/**
 * The start page, the pinned CVs at /pinned, and an account's CV at
 * /cv/<name or address>.
 * In Hub the app lives under /render/APP/<its name>, so paths go after that.
 */
import { useSyncExternalStore } from 'react';

type QdnWindow = Window & { _qdnBase?: string; _qdnName?: string };

export type Route = { page: 'home' } | { page: 'pinned' } | { page: 'cv'; who: string };

const RENDER = /^\/render\/(?:APP|WEBSITE)\/[^/]+/i;

/** The part of `pathname` before the app's own paths: '' outside Hub. */
export function basePath(pathname: string, injected?: string): string {
  const base = injected?.trim().replace(/\/+$/, '');
  if (base) {
    // Core gives the name decoded; the address bar may spell it "Q%20CV". The path's own spelling is used.
    return pathname.split('/').slice(0, base.split('/').length).join('/');
  }
  return RENDER.exec(pathname)?.[0] ?? '';
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseRoute(pathname: string, base = ''): Route {
  const parts = pathname.slice(base.length).split('/').filter(Boolean);
  if (parts[0]?.toLowerCase() === 'pinned') return { page: 'pinned' };
  const who = parts[0]?.toLowerCase() === 'cv' ? decode(parts.slice(1).join('/')).trim() : '';
  return who ? { page: 'cv', who } : { page: 'home' };
}

export function pathOf(route: Route): string {
  if (route.page === 'pinned') return '/pinned';
  return route.page === 'cv' ? `/cv/${encodeURIComponent(route.who)}` : '/';
}

/** How a CV's address names its account: by name, or by address when the name would break a link. */
export function whoFor(name: string, address: string): string {
  return name && !/[/\\?#%]/.test(name) && !/^\.+$/.test(name) ? name : address;
}

function currentBase(): string {
  return basePath(window.location.pathname, (window as QdnWindow)._qdnBase);
}

/** A link to an account's CV that opens in any Hub. */
export function shareLink(who: string): string {
  const app = (window as QdnWindow)._qdnName?.trim() || 'QCV';
  return `qortal://APP/${app}${pathOf({ page: 'cv', who })}`;
}

/** The address bar's path for a page, for a real link. */
export function hrefOf(route: Route): string {
  return `${currentBase()}${pathOf(route)}`;
}

const listeners = new Set<() => void>();

export function navigate(route: Route): void {
  const href = hrefOf(route);
  if (href === window.location.pathname) return;
  window.history.pushState(null, '', href);
  window.scrollTo(0, 0);
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  window.addEventListener('popstate', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('popstate', fn);
  };
}

export function useRoute(): Route {
  const pathname = useSyncExternalStore(subscribe, () => window.location.pathname);
  return parseRoute(pathname, currentBase());
}
