/**
 * Every statement that touches D1.
 *
 * Keeping SQL in one folder means a query can be read next to the index that
 * serves it, instead of being assembled from fragments across the route
 * handlers. The delivery queue has a file of its own, `outbox.ts`.
 */

import { bytesToB64url, randomBytes } from '../lib/bytes';
import type { ChangeSet } from '../changes';

export type SubscriberKind = 'email' | 'push';
export type Cadence = 'instant' | 'weekly';
export type Scope = 'all' | 'followed';
export type EmailStatus = 'pending' | 'active' | 'unsubscribed' | 'bounced';

export interface EmailSubscriber {
  id: string;
  email: string;
  status: EmailStatus;
  cadence: Cadence;
  scope: Scope;
  created_at: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  last_sent_at: string | null;
  bounce_count: number;
  /** Settings links issued before this are refused. Absent until migration 0004 has run. */
  links_valid_from?: string | null;
}

export interface EmailManageCode {
  id: string;
  subscriber_id: string;
  code_hash: string;
  created_at: string;
  expires_at: string;
  attempts: number;
}

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  scope: Scope;
  failure_count: number;
}

export function newId(): string {
  return bytesToB64url(randomBytes(16));
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Addresses are lowercased and trimmed, and nothing else.
 *
 * Stripping Gmail's dots or `+tags` would be presumptuous: those are legitimate
 * distinct addresses at plenty of providers, and treating them as duplicates
 * would silently refuse someone a subscription they are entitled to.
 */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

// ---------------------------------------------------------------- email

export async function findEmailByAddress(db: D1Database, email: string): Promise<EmailSubscriber | null> {
  return db
    .prepare('SELECT * FROM email_subscribers WHERE email = ?')
    .bind(normaliseEmail(email))
    .first<EmailSubscriber>();
}

export async function findEmailById(db: D1Database, id: string): Promise<EmailSubscriber | null> {
  return db.prepare('SELECT * FROM email_subscribers WHERE id = ?').bind(id).first<EmailSubscriber>();
}

/**
 * Create a pending subscription, or revive an existing row.
 *
 * Re-subscribing after unsubscribing has to work, and re-submitting the form
 * while still pending has to not create a second row — so this is an upsert
 * keyed on the address that always lands in `pending` and always returns the
 * id the confirmation link will carry.
 */
export async function upsertPendingEmail(
  db: D1Database,
  input: {
    email: string;
    cadence: Cadence;
    scope: Scope;
    consentIpHash: string | null;
    /** When supplied, subscriber state and follows are committed together. */
    modelIds?: string[];
  },
): Promise<EmailSubscriber> {
  const email = normaliseEmail(input.email);
  const existing = await findEmailByAddress(db, email);
  const timestamp = nowIso();
  const follows = input.modelIds === undefined ? null : [...new Set(input.modelIds)].slice(0, MAX_FOLLOWS);

  const followStatements = (subscriberId: string): D1PreparedStatement[] => {
    if (follows === null) return [];
    return [
      db
        .prepare(`DELETE FROM follows WHERE subscriber_kind = 'email' AND subscriber_id = ?`)
        .bind(subscriberId),
      ...follows.map((modelId) =>
        db
          .prepare(`INSERT INTO follows (subscriber_kind, subscriber_id, model_id) VALUES ('email', ?, ?)`)
          .bind(subscriberId, modelId),
      ),
    ];
  };

  if (existing) {
    const update = db
      .prepare(
        `UPDATE email_subscribers
            SET status = 'pending', cadence = ?, scope = ?, unsubscribed_at = NULL, bounce_count = 0,
                consent_ip_hash = ?, consent_at = ?
          WHERE id = ?`,
      )
      .bind(input.cadence, input.scope, input.consentIpHash, timestamp, existing.id);
    const statements = [update, ...followStatements(existing.id)];
    if (statements.length === 1) await update.run();
    else await db.batch(statements);
    return (await findEmailById(db, existing.id))!;
  }

  const id = newId();
  const insert = db
    .prepare(
      `INSERT INTO email_subscribers
         (id, email, status, cadence, scope, created_at, consent_ip_hash, consent_at)
       VALUES (?, ?, 'pending', ?, ?, ?, ?, ?)`,
    )
    .bind(id, email, input.cadence, input.scope, timestamp, input.consentIpHash, timestamp);
  const statements = [insert, ...followStatements(id)];
  if (statements.length === 1) await insert.run();
  else await db.batch(statements);
  return (await findEmailById(db, id))!;
}

/** Confirming is the evidence of consent, so the connection code kept until then goes. */
export async function activateEmail(db: D1Database, id: string): Promise<void> {
  await db
    .prepare(
      `UPDATE email_subscribers
          SET status = 'active', confirmed_at = COALESCE(confirmed_at, ?), consent_ip_hash = NULL
        WHERE id = ? AND status = 'pending'`,
    )
    .bind(nowIso(), id)
    .run();
}

/**
 * Unsubscribe: delete the address, do not flag it.
 *
 * This used to set `status = 'unsubscribed'` and keep the row — while the
 * unsubscribe page, the in-app panel and SECURITY.md all told the reader their
 * address had been *deleted, not flagged*. The claim was false. On a site whose
 * entire pitch is that its numbers can be checked, a false privacy claim is the
 * worst kind of bug to ship.
 *
 * A suppression row is the conventional choice, and the right one when a list
 * can be added to in bulk: it stops a re-import silently re-subscribing someone
 * who opted out. There is no bulk path here — the only way onto this list is
 * double opt-in by the owner of the address — so a suppression row would retain
 * personal data against an explicit promise while protecting against nothing.
 *
 * Re-subscribing later therefore starts a genuinely fresh record, which is what
 * the same copy already promises.
 */
export async function unsubscribeEmail(db: D1Database, id: string): Promise<void> {
  await db.batch([
    db.prepare(`DELETE FROM follows WHERE subscriber_kind = 'email' AND subscriber_id = ?`).bind(id),
    db.prepare('DELETE FROM email_manage_codes WHERE subscriber_id = ?').bind(id),
    db.prepare('DELETE FROM email_subscribers WHERE id = ?').bind(id),
  ]);
}

export async function updateEmailPreferences(
  db: D1Database,
  id: string,
  input: { cadence: Cadence; modelIds: string[]; scope: Scope },
): Promise<void> {
  const models = [...new Set(input.modelIds)].slice(0, MAX_FOLLOWS);
  const statements: D1PreparedStatement[] = [
    db
      .prepare('UPDATE email_subscribers SET cadence = ?, scope = ? WHERE id = ?')
      .bind(input.cadence, input.scope, id),
    db.prepare(`DELETE FROM follows WHERE subscriber_kind = 'email' AND subscriber_id = ?`).bind(id),
  ];
  for (const modelId of models) {
    statements.push(
      db
        .prepare(`INSERT INTO follows (subscriber_kind, subscriber_id, model_id) VALUES ('email', ?, ?)`)
        .bind(id, modelId),
    );
  }
  await db.batch(statements);
}

export async function storeEmailManageCode(
  db: D1Database,
  subscriberId: string,
  codeHash: string,
  lifetimeSeconds = 10 * 60,
): Promise<void> {
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + lifetimeSeconds * 1000).toISOString();
  await db.batch([
    db.prepare('DELETE FROM email_manage_codes WHERE subscriber_id = ?').bind(subscriberId),
    db
      .prepare(
        `INSERT INTO email_manage_codes (id, subscriber_id, code_hash, created_at, expires_at, attempts)
         VALUES (?, ?, ?, ?, ?, 0)`,
      )
      .bind(newId(), subscriberId, codeHash, createdAt, expiresAt),
  ]);
}

export async function latestEmailManageCode(
  db: D1Database,
  subscriberId: string,
): Promise<EmailManageCode | null> {
  return db
    .prepare(
      `SELECT * FROM email_manage_codes
        WHERE subscriber_id = ?
        ORDER BY created_at DESC
        LIMIT 1`,
    )
    .bind(subscriberId)
    .first<EmailManageCode>();
}

export const MAX_CODE_GUESSES = 5;

/**
 * Spend one guess, and get the code to compare it with.
 *
 * Counting and checking are one statement, so guesses sent at the same moment
 * are counted one by one. Null means there is no code, or none left to guess.
 */
export async function spendManageCodeGuess(
  db: D1Database,
  subscriberId: string,
): Promise<EmailManageCode | null> {
  return db
    .prepare(
      `UPDATE email_manage_codes SET attempts = attempts + 1
        WHERE subscriber_id = ? AND attempts < ${MAX_CODE_GUESSES} AND expires_at > ?
        RETURNING *`,
    )
    .bind(subscriberId, nowIso())
    .first<EmailManageCode>();
}

export async function deleteEmailManageCode(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM email_manage_codes WHERE id = ?').bind(id).run();
}

export async function pruneEmailManageCodes(db: D1Database): Promise<void> {
  await db.prepare('DELETE FROM email_manage_codes WHERE expires_at < ?').bind(nowIso()).run();
}

/** A delivered message also clears earlier bounces: the address works. */
export async function recordEmailSuccess(db: D1Database, id: string): Promise<void> {
  await db
    .prepare('UPDATE email_subscribers SET last_sent_at = ?, bounce_count = 0 WHERE id = ?')
    .bind(nowIso(), id)
    .run();
}

/**
 * Three hard bounces retires an address: it is costing quota and reputation.
 *
 * Only a confirmed one. An address still waiting to be confirmed stays
 * `pending`, because that is what `prunePendingSubscribers` deletes within the
 * week; marked `bounced` it would be kept, connection code and all.
 */
export async function recordEmailBounce(db: D1Database, id: string): Promise<void> {
  await db
    .prepare(
      `UPDATE email_subscribers
          SET bounce_count = bounce_count + 1,
              status = CASE WHEN status = 'active' AND bounce_count + 1 >= 3 THEN 'bounced' ELSE status END
        WHERE id = ?`,
    )
    .bind(id)
    .run();
}

// ---------------------------------------------------------------- push

export async function upsertPushSubscription(
  db: D1Database,
  input: { endpoint: string; p256dh: string; auth: string; scope: Scope },
): Promise<PushSubscriptionRow> {
  const timestamp = nowIso();
  // The browser reissues the same endpoint for the same subscription, so this
  // doubles as "I am still here" — the keys can rotate underneath a stable
  // endpoint and the failure count resets on a fresh opt-in.
  await db
    .prepare(
      `INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, scope, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE
         SET p256dh = excluded.p256dh, auth = excluded.auth, scope = excluded.scope,
             last_seen_at = excluded.last_seen_at, failure_count = 0`,
    )
    .bind(newId(), input.endpoint, input.p256dh, input.auth, input.scope, timestamp, timestamp)
    .run();

  return (await db
    .prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?')
    .bind(input.endpoint)
    .first<PushSubscriptionRow>())!;
}

/** Save what a device chose, without saying anything about whether it works. */
export async function savePushChoices(
  db: D1Database,
  id: string,
  input: { p256dh: string; auth: string; scope: Scope },
): Promise<void> {
  await db
    .prepare('UPDATE push_subscriptions SET p256dh = ?, auth = ?, scope = ?, last_seen_at = ? WHERE id = ?')
    .bind(input.p256dh, input.auth, input.scope, nowIso(), id)
    .run();
}

export async function findPushById(db: D1Database, id: string): Promise<PushSubscriptionRow | null> {
  return db.prepare('SELECT * FROM push_subscriptions WHERE id = ?').bind(id).first<PushSubscriptionRow>();
}

/** Whether any device has accepted a message since then, so our key is good. */
export async function pushWorkedSince(db: D1Database, since: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 AS worked FROM push_subscriptions WHERE last_success_at >= ? LIMIT 1')
    .bind(since)
    .first();
  return row !== null;
}

export async function findPushByEndpoint(
  db: D1Database,
  endpoint: string,
): Promise<PushSubscriptionRow | null> {
  return db
    .prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?')
    .bind(endpoint)
    .first<PushSubscriptionRow>();
}

/**
 * Move a device to the new address its browser was given, choices and all.
 *
 * The row keeps its id, so the models it follows come along untouched. It goes
 * to the back of the sending order until the new address has taken a message.
 */
export async function renewPushSubscription(
  db: D1Database,
  oldEndpoint: string,
  next: { endpoint: string; p256dh: string; auth: string },
): Promise<boolean> {
  const current = await findPushByEndpoint(db, oldEndpoint);
  if (!current) return false;
  if (next.endpoint !== oldEndpoint) await deletePushSubscription(db, next.endpoint);
  await db
    .prepare(
      `UPDATE push_subscriptions
          SET endpoint = ?, p256dh = ?, auth = ?, last_seen_at = ?, last_success_at = NULL
        WHERE id = ?`,
    )
    .bind(next.endpoint, next.p256dh, next.auth, nowIso(), current.id)
    .run();
  return true;
}

export async function deletePushSubscription(db: D1Database, endpoint: string): Promise<void> {
  const row = await db
    .prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?')
    .bind(endpoint)
    .first<{ id: string }>();
  if (!row) return;
  await db.batch([
    db.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(row.id),
    db.prepare(`DELETE FROM follows WHERE subscriber_kind = 'push' AND subscriber_id = ?`).bind(row.id),
  ]);
}

export async function recordPushSuccess(db: D1Database, id: string): Promise<void> {
  await db
    .prepare('UPDATE push_subscriptions SET last_success_at = ?, failure_count = 0 WHERE id = ?')
    .bind(nowIso(), id)
    .run();
}

/** Refusals in a row, while other devices get through, before a device is let go. */
export const MAX_PUSH_FAILURES = 5;

/** Count a refusal that is this device's own fault. The last one takes it off the list. */
export async function recordPushFailure(db: D1Database, device: PushSubscriptionRow): Promise<void> {
  if (device.failure_count + 1 >= MAX_PUSH_FAILURES) {
    await deletePushSubscription(db, device.endpoint);
    return;
  }
  await db
    .prepare('UPDATE push_subscriptions SET failure_count = failure_count + 1 WHERE id = ?')
    .bind(device.id)
    .run();
}

// ---------------------------------------------------------------- follows

export async function setFollows(
  db: D1Database,
  kind: SubscriberKind,
  subscriberId: string,
  modelIds: string[],
): Promise<void> {
  const unique = [...new Set(modelIds)].slice(0, MAX_FOLLOWS);
  const statements: D1PreparedStatement[] = [
    db
      .prepare('DELETE FROM follows WHERE subscriber_kind = ? AND subscriber_id = ?')
      .bind(kind, subscriberId),
  ];
  for (const modelId of unique) {
    statements.push(
      db
        .prepare('INSERT INTO follows (subscriber_kind, subscriber_id, model_id) VALUES (?, ?, ?)')
        .bind(kind, subscriberId, modelId),
    );
  }
  await db.batch(statements);
}

/** A ceiling on follows keeps one subscriber from turning the fan-out into a scan. */
export const MAX_FOLLOWS = 40;

export async function getFollows(
  db: D1Database,
  kind: SubscriberKind,
  subscriberId: string,
): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT model_id FROM follows WHERE subscriber_kind = ? AND subscriber_id = ? ORDER BY model_id')
    .bind(kind, subscriberId)
    .all<{ model_id: string }>();
  return results.map((row) => row.model_id);
}

// ---------------------------------------------------------------- fan-out

function placeholders(count: number): string {
  return new Array(count).fill('?').join(',');
}

const MAX_BOUND_VALUES_PER_QUERY = 80;

function chunked<T>(values: T[], size = MAX_BOUND_VALUES_PER_QUERY): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) chunks.push(values.slice(index, index + size));
  return chunks;
}

// ---------------------------------------------------------------- events

export interface EventRow {
  id: string;
  created_at: string;
  payload: string;
  model_ids: string;
  instant_sent_at: string | null;
  digested_at: string | null;
}

export async function undigestedEvents(db: D1Database): Promise<EventRow[]> {
  const { results } = await db
    .prepare('SELECT * FROM events WHERE digested_at IS NULL ORDER BY created_at')
    .all<EventRow>();
  return results;
}

/** The events with these ids, oldest first. */
export async function eventsById(db: D1Database, ids: string[]): Promise<EventRow[]> {
  const { results } = await db
    .prepare('SELECT * FROM events WHERE id IN (SELECT value FROM json_each(?)) ORDER BY created_at')
    .bind(JSON.stringify(ids))
    .all<EventRow>();
  return results;
}

/** What other events said that were measured from the same starting point. */
export async function setsSince(db: D1Database, since: string, exceptId: string): Promise<ChangeSet[]> {
  const { results } = await db
    .prepare(
      `SELECT payload FROM events
        WHERE id != ? AND json_valid(payload) AND json_extract(payload, '$.since') = ?`,
    )
    .bind(exceptId, since)
    .all<{ payload: string }>();
  return results.map((row) => JSON.parse(row.payload) as ChangeSet);
}

// ---------------------------------------------------------------- rate limit

/**
 * Fixed-window counter. Returns true when the caller is within budget.
 *
 * Fixed windows allow a burst of up to 2× the limit across a boundary, which is
 * fine here: this exists to stop a script enumerating the subscribe endpoint,
 * not to shape traffic precisely. Turnstile is the primary defense; this is the
 * backstop for when it is not configured.
 */
export async function withinRateLimit(
  db: D1Database,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  await db
    .prepare(
      `INSERT INTO rate_limits (bucket, count, window_start) VALUES (?, 1, ?)
       ON CONFLICT(bucket) DO UPDATE
         SET count = CASE WHEN rate_limits.window_start = excluded.window_start
                          THEN rate_limits.count + 1 ELSE 1 END,
             window_start = excluded.window_start`,
    )
    .bind(bucket, windowStart)
    .run();

  const row = await db
    .prepare('SELECT count FROM rate_limits WHERE bucket = ?')
    .bind(bucket)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}

/** Whether a counter has reached its limit in the current window, asked without adding to it. */
export async function usedUp(
  db: D1Database,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  const row = await db
    .prepare('SELECT 1 AS used_up FROM rate_limits WHERE bucket = ? AND window_start = ? AND count >= ?')
    .bind(bucket, windowStart, limit)
    .first();
  return row !== null;
}

/**
 * Housekeeping for the cron: counters are worthless once their window passes.
 * The longest is a day. App error counts share the table (`app-errors.ts`) and
 * stay until they have been reported.
 */
export async function pruneRateLimits(db: D1Database, olderThanSeconds = 48 * 3600): Promise<void> {
  await db
    .prepare(`DELETE FROM rate_limits WHERE window_start < ? AND bucket NOT LIKE 'app-error|%'`)
    .bind(Math.floor(Date.now() / 1000) - olderThanSeconds)
    .run();
}

/**
 * The promise is that an unconfirmed address is gone within a week. This runs
 * several times a day and deletes at six days, so a day of failed runs still
 * keeps it.
 */
const PENDING_MS = 6 * 24 * 60 * 60 * 1000;

/** Counted from the latest sign-up, so somebody who comes back gets their time to confirm. */
export async function prunePendingSubscribers(db: D1Database): Promise<number> {
  const cutoff = new Date(Date.now() - PENDING_MS).toISOString();
  const { results } = await db
    .prepare(
      `SELECT id FROM email_subscribers WHERE status = 'pending' AND COALESCE(consent_at, created_at) < ?`,
    )
    .bind(cutoff)
    .all<{ id: string }>();
  if (results.length === 0) return 0;
  for (const batch of chunked(results.map((row) => row.id))) {
    const inList = placeholders(batch.length);
    await db.batch([
      db
        .prepare(`DELETE FROM follows WHERE subscriber_kind = 'email' AND subscriber_id IN (${inList})`)
        .bind(...batch),
      db.prepare(`DELETE FROM email_manage_codes WHERE subscriber_id IN (${inList})`).bind(...batch),
      db.prepare(`DELETE FROM email_subscribers WHERE id IN (${inList})`).bind(...batch),
    ]);
  }
  return results.length;
}

// -------------------------------------------------- mobile launch notify

export type LaunchStatus = 'pending' | 'active' | 'unsubscribed' | 'notified';

export interface LaunchSubscriber {
  id: string;
  email: string;
  status: LaunchStatus;
  created_at: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  notified_at: string | null;
}

export async function findLaunchByAddress(db: D1Database, email: string): Promise<LaunchSubscriber | null> {
  return db
    .prepare('SELECT * FROM launch_subscribers WHERE email = ?')
    .bind(normaliseEmail(email))
    .first<LaunchSubscriber>();
}

export async function findLaunchById(db: D1Database, id: string): Promise<LaunchSubscriber | null> {
  return db.prepare('SELECT * FROM launch_subscribers WHERE id = ?').bind(id).first<LaunchSubscriber>();
}

/**
 * Create a pending launch signup, or revive an existing row.
 *
 * Same upsert-on-address shape as `upsertPendingEmail`, and for the same
 * reasons: submitting the form twice must not create two rows, and signing up
 * again after unsubscribing must work. One deliberate difference — a row
 * already `notified` is left alone and returned as-is. Its one message has been
 * sent; resetting it to `pending` would mail the same person the same launch
 * announcement a second time.
 */
export async function upsertPendingLaunch(
  db: D1Database,
  input: { email: string; consentIpHash: string | null },
): Promise<LaunchSubscriber> {
  const email = normaliseEmail(input.email);
  const existing = await findLaunchByAddress(db, email);
  const timestamp = nowIso();

  if (existing?.status === 'notified') return existing;

  if (existing) {
    await db
      .prepare(
        `UPDATE launch_subscribers
            SET status = 'pending', unsubscribed_at = NULL,
                consent_ip_hash = ?, consent_at = ?
          WHERE id = ?`,
      )
      .bind(input.consentIpHash, timestamp, existing.id)
      .run();
    return (await findLaunchById(db, existing.id))!;
  }

  const id = newId();
  await db
    .prepare(
      `INSERT INTO launch_subscribers (id, email, status, created_at, consent_ip_hash, consent_at)
       VALUES (?, ?, 'pending', ?, ?, ?)`,
    )
    .bind(id, email, timestamp, input.consentIpHash, timestamp)
    .run();
  return (await findLaunchById(db, id))!;
}

export async function activateLaunch(db: D1Database, id: string): Promise<void> {
  await db
    .prepare(
      `UPDATE launch_subscribers
          SET status = 'active', confirmed_at = COALESCE(confirmed_at, ?), consent_ip_hash = NULL
        WHERE id = ? AND status = 'pending'`,
    )
    .bind(nowIso(), id)
    .run();
}

/** Same rule as price alerts: unsubscribing deletes the address, it does not flag it. */
export async function unsubscribeLaunch(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM launch_subscribers WHERE id = ?').bind(id).run();
}

/** Unconfirmed launch signups go within a week too, matching price alerts. */
export async function prunePendingLaunch(db: D1Database): Promise<number> {
  const cutoff = new Date(Date.now() - PENDING_MS).toISOString();
  const { meta } = await db
    .prepare(
      `DELETE FROM launch_subscribers WHERE status = 'pending' AND COALESCE(consent_at, created_at) < ?`,
    )
    .bind(cutoff)
    .run();
  return meta.changes ?? 0;
}
