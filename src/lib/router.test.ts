import { expect, it } from 'vitest';
import { basePath, parseRoute, pathOf, shareLink, whoFor } from './router';

it('finds the app’s own path in Hub, in a dev build and at the root', () => {
  expect(basePath('/render/APP/QCV/cv/ada')).toBe('/render/APP/QCV');
  expect(basePath('/render/APP/Q%20CV/cv/ada', '/render/APP/Q CV')).toBe('/render/APP/Q%20CV');
  expect(basePath('/cv/ada')).toBe('');
});

it('reads a page from a path and writes it back', () => {
  for (const who of ['ada', 'Ada Lane', 'Ünal', 'QiNKXRfnX9mTodSed1yRQexhL1HA42RHHo']) {
    const route = { page: 'cv', who } as const;
    expect(parseRoute(`/render/APP/QCV${pathOf(route)}`, '/render/APP/QCV')).toEqual(route);
  }
  expect(parseRoute('/pinned')).toEqual({ page: 'pinned' });
  for (const path of ['/', '/cv', '/cv/', '/index.html', '/else']) expect(parseRoute(path)).toEqual({ page: 'home' });
  expect(parseRoute('/cv/100%')).toEqual({ page: 'cv', who: '100%' });
});

it('links by name, or by address when the name would break a link', () => {
  expect(whoFor('Ada Lane', 'Q1')).toBe('Ada Lane');
  for (const name of ['', 'a/b', 'why?', 'a#1', '100%', '..']) expect(whoFor(name, 'Q1')).toBe('Q1');
  expect(shareLink('Ada Lane')).toBe('qortal://APP/QCV/cv/Ada%20Lane');
});
