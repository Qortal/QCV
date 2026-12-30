import { afterEach, expect, it, vi } from 'vitest';
import { errorText, isDecline, publishJson } from './hub';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('tells a decline in Hub from an error', () => {
  expect(isDecline(new Error('User declined request'))).toBe(true);
  expect(isDecline({ error: 'Der Benutzer hat die Anfrage abgelehnt' })).toBe(true);
  expect(isDecline(new Error('Not enough QORT'))).toBe(false);
  expect(isDecline(null)).toBe(false);
});

it('finds the words in whatever Hub rejects with', () => {
  expect(['no', { error: 'no' }, new Error('no')].map((e) => errorText(e))).toEqual(['no', 'no', 'no']);
  expect(errorText({ error: { code: 1 } }, 'Something')).toBe('Something');
});

it('treats an error Hub resolves with as a failed publish', async () => {
  vi.stubGlobal('qortalRequest', () => Promise.resolve({ error: 'No name' }));
  await expect(publishJson({ name: 'ada', identifier: 'x', title: '', description: '', data: {} })).rejects.toEqual({
    error: 'No name',
  });
});

it('asks Hub whether it is there, and does not wait for ever', async () => {
  vi.resetModules();
  vi.stubGlobal('qortalRequest', () => Promise.resolve('HUB_ELECTRON'));
  expect(await (await import('./hub')).insideHub()).toBe(true);

  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('qortalRequest', () => new Promise(() => undefined));
  const alone = (await import('./hub')).insideHub();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(await alone).toBe(false);
});
