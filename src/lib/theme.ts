/**
 * QCV looks like Hub and follows its light or dark mode. index.html sets the
 * mode before the first paint; this follows Hub when it changes.
 */
const KEY = 'qcv-hub-mode';

export function followHubTheme(): void {
  window.addEventListener('message', (event: MessageEvent<unknown>) => {
    const data = event.data as { action?: unknown; theme?: unknown } | null;
    if (!data || typeof data !== 'object' || data.action !== 'THEME_CHANGED') return;
    if (data.theme !== 'light' && data.theme !== 'dark') return;
    const root = document.documentElement;
    root.setAttribute('data-theme', data.theme);
    root.style.colorScheme = data.theme;
    root.style.backgroundColor = '';
    try {
      localStorage.setItem(KEY, data.theme);
    } catch {
      // A private window: the mode still applies to this page.
    }
  });
}
