import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { DELIVERY_ALERT_TITLE, deliveryProblems, pushKeysProblem, runDeliveryAlarm } from './alarm';
import { recordEvent } from './db/outbox';
import type { Env } from './env';
import { clearDatabase, subscribe, subscribePush } from '../test/helpers';

const live = {
  ...env,
  EMAIL_TRANSPORT: 'cloudflare',
  EMAIL_API_TOKEN: 'test-email-token',
  CLOUDFLARE_ACCOUNT_ID: 'acct',
  GITHUB_DISPATCH_TOKEN: 'test-github-token',
  GITHUB_REPO: 'example/repo',
} as unknown as Env;
const tuesday = new Date('2026-12-29T12:00:00Z');

beforeEach(clearDatabase);

function outside(options: { emailKey?: number; issues?: unknown[] } = {}) {
  const calls: { method: string; url: string; body: string }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ method: init?.method ?? 'GET', url, body: String(init?.body ?? '') });
    if (url.includes('tokens/verify')) return new Response('{}', { status: options.emailKey ?? 200 });
    return Response.json(url.includes('/issues?') ? (options.issues ?? []) : {});
  }) as typeof fetch;
  return { fetchImpl, writes: () => calls.filter((call) => call.method !== 'GET') };
}

async function stuckEmail() {
  await subscribe('reader@example.com', 'all', []);
  await recordEvent(env.DB, 'e1', '{}', ['m']);
  await env.DB.prepare('UPDATE events SET created_at = ?')
    .bind(new Date(Date.now() - 2 * 3600_000).toISOString())
    .run();
}

describe('what counts as a problem', () => {
  it('is nothing on a normal day', async () => {
    expect(await deliveryProblems(live, tuesday, outside().fetchImpl)).toEqual([]);
  });

  it('includes an email key that has stopped working, before anything needs sending', async () => {
    expect((await deliveryProblems(live, tuesday, outside({ emailKey: 401 }).fetchImpl)).join()).toContain(
      'refuses the email key',
    );
    // An outage at Cloudflare is not a bad key.
    expect(await deliveryProblems(live, tuesday, outside({ emailKey: 503 }).fetchImpl)).toEqual([]);
  });

  it('includes push keys that do not belong together', async () => {
    expect(await pushKeysProblem(live)).toBeNull();
    expect(
      await pushKeysProblem({ ...live, VAPID_PRIVATE_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE' }),
    ).toBe('not a matching pair');
    expect(await pushKeysProblem({ ...live, VAPID_PRIVATE_KEY: undefined })).toBe('not set');
  });

  it('includes a digest that never started, once Monday afternoon is under way', async () => {
    const problems = (at: string) => deliveryProblems(live, new Date(at), outside().fetchImpl);
    expect(await problems('2026-12-28T14:00:00Z')).toEqual([]);
    expect((await problems('2026-12-28T16:00:00Z')).join()).toContain('digest');
  });

  it('includes a push that reached nobody', async () => {
    await subscribePush('one', 'all');
    await recordEvent(env.DB, 'e1', '{}', ['m']);
    const problems = async () => (await deliveryProblems(live, tuesday, outside().fetchImpl)).join();
    expect(await problems()).toBe('');
    await env.DB.prepare("UPDATE deliveries SET outcome = 'failed:keys'").run();
    expect(await problems()).toContain('reached nobody');
  });

  it('includes mail that is not going out, without saying how many or who', async () => {
    await stuckEmail();
    const text = (await deliveryProblems(live, tuesday, outside().fetchImpl)).join();
    expect(text).toContain('waiting');
    expect(text).not.toContain('@');
  });
});

describe('the issue', () => {
  const open = (updated_at: string) => [{ number: 7, title: DELIVERY_ALERT_TITLE, updated_at }];

  it('is opened once', async () => {
    await stuckEmail();
    const site = outside();
    expect(await runDeliveryAlarm(live, tuesday, site.fetchImpl)).toBe('opened');
    expect(site.writes()).toHaveLength(1);
    expect(site.writes()[0].body).not.toContain('reader@');
  });

  it('is added to daily, not hourly', async () => {
    await stuckEmail();
    const recent = outside({ issues: open('2026-12-29T09:00:00Z') });
    expect(await runDeliveryAlarm(live, tuesday, recent.fetchImpl)).toBe('already open');
    expect(recent.writes()).toEqual([]);
    expect(
      await runDeliveryAlarm(live, tuesday, outside({ issues: open('2026-12-28T09:00:00Z') }).fetchImpl),
    ).toBe('updated');
  });

  it('closes itself on recovery, and a healthy hour is silent', async () => {
    const site = outside({ issues: open('2026-12-28T09:00:00Z') });
    expect(await runDeliveryAlarm(live, tuesday, site.fetchImpl)).toBe('closed');
    expect(site.writes().map((call) => call.method)).toEqual(['POST', 'PATCH']);
    const quiet = outside();
    expect(await runDeliveryAlarm(live, tuesday, quiet.fetchImpl)).toBe('ok');
    expect(quiet.writes()).toEqual([]);
  });
});
