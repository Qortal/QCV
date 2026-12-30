import { afterEach, expect, it, vi } from 'vitest';
import { errorText, isDecline, publish } from './hub';

const resource = { name: 'ada', service: 'JSON', identifier: 'x', title: '', description: '', data64: 'e30=' };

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
  await expect(publish([resource])).rejects.toEqual({ error: 'No name' });
});

it('publishes several things in one request, and says why when some of them failed', async () => {
  const failed = { message: 'Some failed', error: { unsuccessfulPublishes: [{ reason: 'Not enough QORT', identifier: 'x' }] } };
  const ask = vi.fn<(r: { action: string }) => Promise<unknown>>(() => Promise.resolve<unknown>([{ signature: 'a' }, { signature: 'b' }]));
  vi.stubGlobal('qortalRequest', ask);
  await publish([resource, { ...resource, identifier: 'y' }]);
  expect(ask.mock.calls.map(([r]) => r.action)).toEqual(['PUBLISH_MULTIPLE_QDN_RESOURCES']);
  ask.mockResolvedValue(failed);
  const error: unknown = await publish([resource, resource]).catch((e: unknown) => e);
  expect(errorText(error)).toBe('Not enough QORT');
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

it('counts an answer that comes after the wait', async () => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('qortalRequest', () => new Promise((done) => setTimeout(() => done('HUB_ELECTRON'), 5_000)));
  const { insideHub } = await import('./hub');
  const first = insideHub();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(await first).toBe(false);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(await insideHub()).toBe(true);
});

it('asks again after a request that failed', async () => {
  vi.resetModules();
  const request = vi.fn().mockRejectedValueOnce(new Error('Timed out')).mockResolvedValue('HUB_ELECTRON');
  vi.stubGlobal('qortalRequest', request);
  const { insideHub } = await import('./hub');
  expect(await insideHub()).toBe(false);
  expect(await insideHub()).toBe(true);
  expect(await insideHub()).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
});
