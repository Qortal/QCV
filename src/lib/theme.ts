/**
 * Dark or light, as the person chose it here: dark until they do. index.html
 * sets it before the first paint, from the same key.
 */
import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';

const KEY = 'qcv-theme';
const listeners = new Set<() => void>();

export function currentTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

export function setTheme(theme: Theme): void {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
  root.style.backgroundColor = '';
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // A private window: it still applies to this visit.
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme);
}
