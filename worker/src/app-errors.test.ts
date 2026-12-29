import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { APP_ERROR_TITLE, MAX_DISTINCT, appErrorKey, countAppError, runAppErrorWatch } from './app-errors';
import { pruneRateLimits } from './db/queries';
import type { Env } from './env';

const REPORT = {
  app: '0.2.6',
  platform: 'ios',
  update: 'store',
  kind: 'screen',
  screen: 'estimate',
  name: 'TypeError',
  at: '1:48213',
};

const send = (body: unknown) =>
  SELF.fetch('https://alerts.example.com/v1/app-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' },
    body: JSON.stringify(body),
  });

const counted = async () =>
  (
    await env.DB.prepare(`SELECT bucket, count FROM rate_limits WHERE bucket LIKE 'app-error|%'`).all<{
      bucket: string;
      count: number;
    }>()
  ).results;

/** A fake GitHub that records every call. */
function fake(openIssues: { number: number; title: string }[] = [], onWrite?: () => Promise<void>) {
  const calls: { method: string; url: string; body: { title?: string; body?: string } }[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!init?.method) return new Response(JSON.stringify(openIssues));
    calls.push({ method: init.method, url: String(input), body: JSON.parse(String(init.body)) });
    await onWrite?.();
    return new Response('{}', { status: 201 });
  }) as typeof fetch;
  return { calls, impl };
}
const withToken = { ...env, GITHUB_DISPATCH_TOKEN: 'test-token-not-real' } as unknown as Env;

beforeEach(async () => {
  await env.DB.exec('DELETE FROM rate_limits');
});

describe('app error reports', () => {
  it('counts the same error once per report, and keeps nothing else that was sent', async () => {
    expect((await send({ ...REPORT, message: 'my private prompt' })).status).toBe(204);
    expect((await send(REPORT)).status).toBe(204);
    expect(await counted()).toEqual([
      { bucket: 'app-error|0.2.6|ios|store|screen|estimate|TypeError|1:48213', count: 2 },
    ]);
  });

  it.each([
    ['an error name with text in it', { name: 'TypeError: my private prompt' }],
    ['a screen that does not exist', { screen: 'admin' }],
    ['a platform that does not exist', { platform: 'web' }],
    ['a version with text in it', { app: '0.2.6 | x' }],
    ['an update that is not an id', { update: 'x' }],
    ['a place that is a path', { at: '/Users/someone/app.js:1:2' }],
    ['a missing kind', { kind: undefined }],
  ])('refuses %s', async (_, change) => {
    expect((await send({ ...REPORT, ...change })).status).toBe(400);
    expect(await counted()).toEqual([]);
  });

  it('limits one address, and a flood of invented errors', async () => {
    for (let index = 0; index < 20; index += 1) await send(REPORT);
    expect((await send(REPORT)).status).toBe(429);
    // All but the last few in one statement; the limit is what is tested, not the writing.
    const flood = Array.from({ length: MAX_DISTINCT + 5 }, (_, index) =>
      appErrorKey({ ...REPORT, at: `1:${index}` }),
    );
    await env.DB.batch(
      flood
        .slice(0, MAX_DISTINCT - 5)
        .map((key) =>
          env.DB.prepare('INSERT INTO rate_limits (bucket, count, window_start) VALUES (?, 1, 0)').bind(key),
        ),
    );
    for (const key of flood.slice(MAX_DISTINCT - 5)) await countAppError(env.DB, key);
    await countAppError(env.DB, appErrorKey(REPORT));
    const rows = await counted();
    expect(rows).toHaveLength(MAX_DISTINCT);
    expect(rows.find((row) => row.bucket.endsWith('|1:48213'))?.count).toBe(21);
  });

  it('opens one issue, then forgets what it reported', async () => {
    await countAppError(env.DB, appErrorKey(REPORT));
    const github = fake();
    expect(await runAppErrorWatch(withToken, github.impl)).toEqual({ reported: 1 });
    expect(github.calls).toHaveLength(1);
    expect(github.calls[0]!.body.title).toBe(APP_ERROR_TITLE);
    expect(github.calls[0]!.body.body).toContain(
      '| 1 | error screen | estimate | TypeError | `1:48213` | 0.2.6 | ios | `store` |',
    );
    expect(await counted()).toEqual([]);
    expect(await runAppErrorWatch(withToken, github.impl)).toEqual({ reported: 0 });
    expect(github.calls).toHaveLength(1);
  });

  it('adds to the open issue, and keeps a report that arrives meanwhile', async () => {
    await countAppError(env.DB, appErrorKey(REPORT));
    const github = fake([{ number: 7, title: APP_ERROR_TITLE }], () =>
      countAppError(env.DB, appErrorKey(REPORT)),
    );
    await runAppErrorWatch(withToken, github.impl);
    expect(github.calls[0]!.url).toMatch(/\/issues\/7\/comments$/);
    expect((await counted())[0]?.count).toBe(1);
  });

  it('keeps the counts when GitHub refuses or there is no token', async () => {
    await countAppError(env.DB, appErrorKey(REPORT));
    const refuse = (async () => new Response('no', { status: 403 })) as unknown as typeof fetch;
    await expect(runAppErrorWatch(withToken, refuse)).rejects.toThrow('403');
    const noToken = { ...env, GITHUB_DISPATCH_TOKEN: undefined } as unknown as Env;
    expect(await runAppErrorWatch(noToken)).toEqual({ reported: 0, reason: 'no token' });
    await pruneRateLimits(env.DB, -10);
    expect(await counted()).toHaveLength(1);
  });
});
