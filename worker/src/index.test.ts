import { SELF, createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { recordEvent } from './db/outbox';
import type { Env } from './env';
import { clearDatabase, subscribe } from '../test/helpers';
import { signPayload } from './lib/signature';
import type { ChangeSet } from './changes';

const API = 'https://alerts.example.com';
const ORIGIN = 'https://andrewavery7.github.io';

beforeEach(clearDatabase);

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return SELF.fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
}

/** Pull the confirmation token straight out of the database, as the mail would carry it. */
async function subscriberId(email: string): Promise<string> {
  const row = await env.DB.prepare('SELECT id FROM email_subscribers WHERE email = ?')
    .bind(email)
    .first<{ id: string }>();
  if (!row) throw new Error(`no subscriber for ${email}`);
  return row.id;
}

async function tokenFor(purpose: string, id: string): Promise<string> {
  const { issueToken } = await import('./lib/tokens');
  return issueToken(env.TOKEN_SECRET!, purpose as 'confirm', id);
}

describe('meta endpoints', () => {
  it('reports what is actually configured', async () => {
    const response = await SELF.fetch(`${API}/health`);
    const body = (await response.json()) as { ok: boolean; checks: Record<string, unknown> };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.checks.database).toBe('ok');
    // The key pair check is the point of this endpoint: a mismatched pair
    // produces valid-looking JWTs that every push service silently rejects.
    expect(body.checks.vapidKeyPair).toBe('ok');
    expect(body.checks.lastDelivered).toEqual({ email: null, push: null, digest: null });
  });

  const healthWith = async (changes: Partial<Env>) =>
    worker.fetch!(
      new Request(`${API}/health`) as never,
      { ...env, ...changes } as Env,
      createExecutionContext(),
    );

  /** It answered 200 for a mismatched pair, the failure it was written to catch. */
  it('is unhealthy when the push keys do not belong together', async () => {
    const response = await healthWith({ VAPID_PRIVATE_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE' });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      checks: { vapidKeyPair: 'not a matching pair' },
    });
  });

  it('is unhealthy without what it needs to send email', async () => {
    expect((await healthWith({ EMAIL_TRANSPORT: 'cloudflare', EMAIL_API_TOKEN: undefined })).status).toBe(
      503,
    );
    expect((await healthWith({ VAPID_PUBLIC_KEY: undefined })).status).toBe(503);
  });

  it('is unhealthy while mail is stuck, and says nothing about who', async () => {
    await subscribe('reader@example.com', 'all', []);
    await recordEvent(env.DB, 'e1', '{}', ['m']);
    await env.DB.prepare('UPDATE events SET created_at = ?')
      .bind(new Date(Date.now() - 2 * 3600_000).toISOString())
      .run();
    const response = await healthWith({});
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).toContain('"emailQueue":"stuck"');
    expect(text).not.toContain('reader');
  });

  it('publishes the VAPID public key so the browser can subscribe', async () => {
    const body = (await (await SELF.fetch(`${API}/v1/config`)).json()) as Record<string, unknown>;
    expect(body.pushEnabled).toBe(true);
    expect(typeof body.vapidPublicKey).toBe('string');
    expect(body.turnstileRequired).toBe(false);
  });

  it('serves the native verification document with anti-framing headers', async () => {
    const response = await SELF.fetch(`${API}/v1/mobile-turnstile`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await response.text()).toContain('mobile_email_alerts');
  });
});

describe('mobile launch notify (closed)', () => {
  async function launchId(email: string): Promise<string> {
    const row = await env.DB.prepare('SELECT id FROM launch_subscribers WHERE email = ?')
      .bind(email)
      .first<{ id: string }>();
    if (!row) throw new Error(`no launch signup for ${email}`);
    return row.id;
  }

  async function launchRow(email: string) {
    return env.DB.prepare('SELECT * FROM launch_subscribers WHERE email = ?')
      .bind(email)
      .first<{ status: string }>();
  }

  /** A signup made before the list closed, written the way the old endpoint wrote it. */
  async function seed(email: string): Promise<void> {
    const { upsertPendingLaunch } = await import('./db/queries');
    await upsertPendingLaunch(env.DB, { email, consentIpHash: null });
  }

  /**
   * The apps shipped, so the list is closed. Anything still posting here learns
   * that the thing it was waiting for has happened — and where to get it —
   * rather than getting a 404 that reads like a typo.
   */
  it('refuses new signups with 410 and the store links, and stores nothing', async () => {
    const response = await post('/v1/launch/subscribe', { email: 'late@example.com' });
    expect(response.status).toBe(410);
    const body = JSON.stringify(await response.json());
    expect(body).toContain('apps.apple.com/app/id6800386428');
    expect(body).toContain('play.google.com/store/apps/details?id=com.promptspend.app');
    expect(await launchRow('late@example.com')).toBeNull();
  });

  it('still confirms a signup made before the close, and still lets it leave', async () => {
    await seed('reader@example.com');

    const token = await tokenFor('launch-confirm', await launchId('reader@example.com'));
    const confirmed = await SELF.fetch(`${API}/v1/launch/confirm?t=${encodeURIComponent(token)}`);
    expect(confirmed.status).toBe(200);
    expect((await launchRow('reader@example.com'))?.status).toBe('active');

    const unsubToken = await tokenFor('launch-unsubscribe', await launchId('reader@example.com'));
    const gone = await SELF.fetch(`${API}/v1/launch/unsubscribe?t=${encodeURIComponent(unsubToken)}`, {
      method: 'POST',
    });
    expect(gone.status).toBe(200);
    // Deleted, not flagged — the same promise the price-alert list makes.
    expect(await launchRow('reader@example.com')).toBeNull();
  });

  it('asks before unsubscribing on GET, so a link scanner cannot remove someone', async () => {
    await seed('scanner@example.com');
    const token = await tokenFor('launch-unsubscribe', await launchId('scanner@example.com'));

    const asked = await SELF.fetch(`${API}/v1/launch/unsubscribe?t=${encodeURIComponent(token)}`);
    expect(asked.status).toBe(200);
    expect(await asked.text()).toContain('Leave the app-launch list?');
    expect(await launchRow('scanner@example.com')).not.toBeNull();
  });

  /**
   * The reason this list had its own token purposes. A token minted for one
   * list must stay inert against the other, closed or not.
   */
  it('will not confirm a launch signup with a price-alert token', async () => {
    await seed('crossed@example.com');
    const wrongPurpose = await tokenFor('confirm', await launchId('crossed@example.com'));

    const response = await SELF.fetch(`${API}/v1/launch/confirm?t=${encodeURIComponent(wrongPurpose)}`);
    expect(response.status).toBe(410);
    expect((await launchRow('crossed@example.com'))?.status).toBe('pending');
  });
});

describe('CORS', () => {
  it('echoes an allowed origin', async () => {
    const response = await SELF.fetch(`${API}/v1/config`, { headers: { Origin: ORIGIN } });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  /**
   * These endpoints take an email address. An unrestricted policy would let any
   * page on the web submit one from a visitor's browser.
   */
  it('refuses an origin that is not on the allowlist', async () => {
    const response = await SELF.fetch(`${API}/v1/config`, { headers: { Origin: 'https://evil.example' } });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('email lifecycle', () => {
  it('runs subscribe → confirm → change preferences → unsubscribe', async () => {
    const subscribed = await post('/v1/email/subscribe', {
      email: 'reader@example.com',
      cadence: 'instant',
      scope: 'followed',
      models: ['gpt-5.6-sol', 'claude-sonnet-5'],
    });
    expect(subscribed.status).toBe(200);

    const id = await subscriberId('reader@example.com');
    // Nothing is deliverable until the address is confirmed.
    expect(
      (
        await env.DB.prepare('SELECT status FROM email_subscribers WHERE id = ?')
          .bind(id)
          .first<{ status: string }>()
      )?.status,
    ).toBe('pending');

    const confirm = await SELF.fetch(
      `${API}/v1/email/confirm?t=${encodeURIComponent(await tokenFor('confirm', id))}`,
    );
    expect(confirm.status).toBe(200);
    expect(await confirm.text()).toContain("You're on the list");

    const preferencesToken = await tokenFor('preferences', id);
    const read = await SELF.fetch(`${API}/v1/preferences?t=${encodeURIComponent(preferencesToken)}`);
    const prefs = (await read.json()) as { status: string; models: string[] };
    expect(prefs.status).toBe('active');
    expect(prefs.models.sort()).toEqual(['claude-sonnet-5', 'gpt-5.6-sol']);

    const updated = await post(`/v1/preferences?t=${encodeURIComponent(preferencesToken)}`, {
      cadence: 'weekly',
      scope: 'all',
      models: [],
    });
    expect(updated.status).toBe(200);

    const unsubscribe = await SELF.fetch(
      `${API}/v1/email/unsubscribe?t=${encodeURIComponent(await tokenFor('unsubscribe', id))}`,
      { method: 'POST' },
    );
    expect(unsubscribe.status).toBe(200);
    expect(await unsubscribe.text()).toContain("You're unsubscribed");
  });

  /**
   * Mail clients and security scanners prefetch links. If GET unsubscribed on
   * sight, a scanner would silently remove people from the list.
   */
  it('asks before unsubscribing on a GET, and acts on the POST', async () => {
    await post('/v1/email/subscribe', { email: 'reader@example.com', cadence: 'weekly', scope: 'all' });
    const id = await subscriberId('reader@example.com');
    const token = await tokenFor('unsubscribe', id);

    const prefetch = await SELF.fetch(`${API}/v1/email/unsubscribe?t=${encodeURIComponent(token)}`);
    expect(await prefetch.text()).toContain('Unsubscribe from price alerts?');
    expect(
      (
        await env.DB.prepare('SELECT status FROM email_subscribers WHERE id = ?')
          .bind(id)
          .first<{ status: string }>()
      )?.status,
    ).not.toBe('unsubscribed');
  });

  /** RFC 8058: the mail client POSTs with the token in the query string. */
  it('honors a one-click unsubscribe from a mail client', async () => {
    await post('/v1/email/subscribe', { email: 'reader@example.com', cadence: 'weekly', scope: 'all' });
    const id = await subscriberId('reader@example.com');

    const response = await SELF.fetch(
      `${API}/v1/email/unsubscribe?t=${encodeURIComponent(await tokenFor('unsubscribe', id))}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'List-Unsubscribe=One-Click',
      },
    );

    expect(response.status).toBe(200);
    // Deleted, not flagged — which is what the unsubscribe page promises.
    expect(await env.DB.prepare('SELECT id FROM email_subscribers WHERE id = ?').bind(id).first()).toBeNull();
  });

  it('answers identically whether or not the address is already known', async () => {
    const first = await post('/v1/email/subscribe', {
      email: 'reader@example.com',
      cadence: 'weekly',
      scope: 'all',
    });
    const second = await post('/v1/email/subscribe', {
      email: 'reader@example.com',
      cadence: 'weekly',
      scope: 'all',
    });
    expect(await first.json()).toEqual(await second.json());
  });

  it('does not let a public re-subscribe rewrite an active subscriber', async () => {
    await post('/v1/email/subscribe', {
      email: 'reader@example.com',
      cadence: 'weekly',
      scope: 'followed',
      models: ['claude-sonnet-5'],
    });
    const id = await subscriberId('reader@example.com');
    await SELF.fetch(`${API}/v1/email/confirm?t=${encodeURIComponent(await tokenFor('confirm', id))}`);

    const response = await post('/v1/email/subscribe', {
      email: 'reader@example.com',
      cadence: 'instant',
      scope: 'all',
      models: [],
    });

    expect(response.status).toBe(200);
    expect(
      await env.DB.prepare('SELECT status, cadence, scope FROM email_subscribers WHERE id = ?')
        .bind(id)
        .first(),
    ).toMatchObject({ status: 'active', cadence: 'weekly', scope: 'followed' });
    const follows = await env.DB.prepare('SELECT model_id FROM follows WHERE subscriber_id = ?')
      .bind(id)
      .all();
    expect(follows.results).toEqual([{ model_id: 'claude-sonnet-5' }]);
  });

  it('rejects a preferences token that was issued for unsubscribing', async () => {
    await post('/v1/email/subscribe', { email: 'reader@example.com', cadence: 'weekly', scope: 'all' });
    const id = await subscriberId('reader@example.com');
    const response = await SELF.fetch(
      `${API}/v1/preferences?t=${encodeURIComponent(await tokenFor('unsubscribe', id))}`,
    );
    expect(response.status).toBe(401);
  });

  it.each([
    ['a missing address', { cadence: 'weekly', scope: 'all' }],
    ['a malformed address', { email: 'not-an-address', cadence: 'weekly', scope: 'all' }],
    ['an unknown cadence', { email: 'a@example.com', cadence: 'hourly', scope: 'all' }],
    [
      'followed scope with no models',
      { email: 'a@example.com', cadence: 'weekly', scope: 'followed', models: [] },
    ],
  ])('refuses %s', async (_label, body) => {
    expect((await post('/v1/email/subscribe', body)).status).toBe(400);
  });
});

describe('native email preference access', () => {
  async function activeSubscriber(email = 'reader@example.com') {
    await post('/v1/email/subscribe', { email, cadence: 'weekly', scope: 'all' });
    const id = await subscriberId(email);
    await SELF.fetch(`${API}/v1/email/confirm?t=${encodeURIComponent(await tokenFor('confirm', id))}`);
    return id;
  }

  it('answers a management-code request identically for known and unknown addresses', async () => {
    const id = await activeSubscriber();
    const known = await post('/v1/email/manage/request', { email: 'reader@example.com' });
    const unknown = await post('/v1/email/manage/request', { email: 'nobody@example.com' });

    expect(await known.json()).toEqual(await unknown.json());
    expect(
      await env.DB.prepare('SELECT subscriber_id FROM email_manage_codes WHERE subscriber_id = ?')
        .bind(id)
        .first(),
    ).not.toBeNull();
    expect(
      (await env.DB.prepare('SELECT COUNT(*) AS count FROM email_manage_codes').first<{ count: number }>())
        ?.count,
    ).toBe(1);
  });

  it('exchanges a single-use code for native preferences access', async () => {
    const id = await activeSubscriber();
    const { hashManageCode } = await import('./lib/manage-code');
    const { storeEmailManageCode } = await import('./db/queries');
    const code = '482731';
    await storeEmailManageCode(env.DB, id, await hashManageCode(env.TOKEN_SECRET!, id, code));

    const verified = await post('/v1/email/manage/verify', { email: 'reader@example.com', code });
    const body = (await verified.json()) as {
      ok: boolean;
      token: string;
      preferences: { cadence: string; email: string; scope: string };
    };

    expect(verified.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.preferences).toMatchObject({ email: 'reader@example.com', cadence: 'weekly', scope: 'all' });
    expect(body.token).not.toContain('reader@example.com');
    expect(
      await env.DB.prepare('SELECT id FROM email_manage_codes WHERE subscriber_id = ?').bind(id).first(),
    ).toBeNull();

    const preferences = await SELF.fetch(`${API}/v1/preferences`, {
      headers: { Authorization: `Bearer ${body.token}` },
    });
    expect(preferences.status).toBe(200);
    expect(await preferences.json()).toMatchObject({ email: 'reader@example.com', status: 'active' });

    const replay = await post('/v1/email/manage/verify', { email: 'reader@example.com', code });
    expect(replay.status).toBe(400);
  });

  it('invalidates a management code after five wrong attempts', async () => {
    const id = await activeSubscriber();
    const { hashManageCode } = await import('./lib/manage-code');
    const { storeEmailManageCode } = await import('./db/queries');
    await storeEmailManageCode(env.DB, id, await hashManageCode(env.TOKEN_SECRET!, id, '123456'));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(
        (await post('/v1/email/manage/verify', { email: 'reader@example.com', code: '654321' })).status,
      ).toBe(400);
    }
    expect(
      await env.DB.prepare('SELECT id FROM email_manage_codes WHERE subscriber_id = ?').bind(id).first(),
    ).toBeNull();
  });
});

describe('push subscribe', () => {
  const KEYS = { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) };

  it('accepts a subscription from a real push service', async () => {
    const response = await post('/v1/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      keys: KEYS,
      scope: 'followed',
      models: ['gpt-5.6-sol'],
    });
    expect(response.status).toBe(200);
  });

  /**
   * Without the host allowlist, the endpoint field is a server-side request
   * forgery primitive: an attacker registers an internal URL and this worker
   * POSTs to it, from Cloudflare's network, on every price change.
   */
  it.each([
    'https://evil.example.com/collect',
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://192.168.1.1/admin',
    'https://localhost:8080/',
  ])('refuses %s as a push endpoint', async (endpoint) => {
    const response = await post('/v1/push/subscribe', { endpoint, keys: KEYS, scope: 'all' });
    expect(response.status).toBe(400);
  });

  it('refuses subscription keys of the wrong size', async () => {
    const response = await post('/v1/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      keys: { p256dh: 'too-short', auth: 'C'.repeat(22) },
      scope: 'all',
    });
    expect(response.status).toBe(400);
  });
});

describe('notify', () => {
  const CHANGE_SET: ChangeSet = {
    eventId: 'catalog-abc123def456',
    generatedAt: '2026-08-02T06:00:00.000Z',
    changes: [
      {
        modelId: 'gpt-5.6-sol',
        displayName: 'GPT-5.6 Sol',
        provider: 'OpenAI',
        kind: 'price',
        before: { input: 5, output: 30 },
        after: { input: 4, output: 24 },
      },
    ],
  };

  async function signedPost(body: unknown, secret = env.NOTIFY_SECRET!, timestamp?: string) {
    const raw = JSON.stringify(body);
    const stamp = timestamp ?? String(Math.floor(Date.now() / 1000));
    return SELF.fetch(`${API}/v1/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PromptSpend-Timestamp': stamp,
        'X-PromptSpend-Signature': `v1=${await signPayload(secret, stamp, raw)}`,
      },
      body: raw,
    });
  }

  it('accepts a correctly signed change set', async () => {
    const response = await signedPost(CHANGE_SET);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, eventId: CHANGE_SET.eventId });
  });

  it('treats a repeat of the same event as a no-op', async () => {
    await signedPost(CHANGE_SET);
    const repeat = await signedPost(CHANGE_SET);
    expect(await repeat.json()).toMatchObject({ duplicate: true });
  });

  it('refuses an unsigned or wrongly signed call', async () => {
    const raw = JSON.stringify(CHANGE_SET);
    const unsigned = await SELF.fetch(`${API}/v1/notify`, { method: 'POST', body: raw });
    expect(unsigned.status).toBe(401);

    expect((await signedPost(CHANGE_SET, 'the-wrong-secret-entirely')).status).toBe(401);
  });

  /** A captured request must not stay valid indefinitely. */
  it('refuses a replayed call from more than five minutes ago', async () => {
    const stale = String(Math.floor(Date.now() / 1000) - 600);
    expect((await signedPost(CHANGE_SET, env.NOTIFY_SECRET!, stale)).status).toBe(401);
  });

  it('refuses a signature that does not cover the body actually sent', async () => {
    const stamp = String(Math.floor(Date.now() / 1000));
    const response = await SELF.fetch(`${API}/v1/notify`, {
      method: 'POST',
      headers: {
        'X-PromptSpend-Timestamp': stamp,
        'X-PromptSpend-Signature': `v1=${await signPayload(env.NOTIFY_SECRET!, stamp, JSON.stringify(CHANGE_SET))}`,
      },
      body: JSON.stringify({ ...CHANGE_SET, changes: [] }),
    });
    expect(response.status).toBe(401);
  });

  it('rejects a signed but malformed change set with a reason', async () => {
    const response = await signedPost({ eventId: 'short', generatedAt: 'nonsense', changes: [] });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toContain('invalid');
  });
});

describe('timers', () => {
  afterEach(() => vi.restoreAllMocks());

  const fire = async (cron: string, at: string) => {
    const ctx = createExecutionContext();
    await worker.scheduled!(
      { cron, scheduledTime: Date.parse(at), noRetry() {} } as ScheduledController,
      env,
      ctx,
    );
    await waitOnExecutionContext(ctx);
  };

  it('delivers what is still owed every five minutes', async () => {
    await subscribe('reader@example.com', 'all', []);
    const set: ChangeSet = {
      eventId: 'catalog-abc123def456',
      generatedAt: '2026-08-02T06:00:00.000Z',
      changes: [
        {
          modelId: 'm',
          displayName: 'M',
          provider: 'OpenAI',
          kind: 'price',
          before: { input: 5, output: 30 },
          after: { input: 4, output: 24 },
        },
      ],
    };
    await recordEvent(env.DB, set.eventId, JSON.stringify(set), ['m']);
    await fire('*/5 * * * *', '2026-12-29T09:05:00Z');
    expect(await env.DB.prepare('SELECT outcome FROM deliveries').first()).toEqual({ outcome: 'sent' });
  });

  it('starts a digest that the Monday timer missed, once', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 503 }));
    await subscribe('reader@example.com', 'all', [], 'weekly');
    await fire('*/5 * * * *', '2026-12-28T14:35:00Z');
    await fire('0 14 * * MON', '2026-12-28T14:00:00Z');
    expect((await env.DB.prepare('SELECT outcome FROM deliveries').all()).results).toEqual([
      { outcome: 'sent' },
    ]);
  });

  /** Cleanup used to run only after a successful digest. */
  it('keeps the promise to delete unconfirmed addresses without any digest', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 503 }));
    await post('/v1/email/subscribe', {
      email: 'pending@example.com',
      cadence: 'weekly',
      scope: 'all',
      modelIds: [],
    });
    await env.DB.prepare('UPDATE email_subscribers SET consent_at = ?')
      .bind(new Date(Date.now() - 7 * 86_400_000).toISOString())
      .run();
    await fire('17 7,9,13,19 * * *', '2026-12-29T07:17:00Z');
    expect(await env.DB.prepare('SELECT id FROM email_subscribers').first()).toBeNull();
  });
});

describe('unknown routes', () => {
  it('404s without leaking anything', async () => {
    const response = await SELF.fetch(`${API}/v1/does-not-exist`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found.' });
  });
});
