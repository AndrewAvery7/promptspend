/**
 * The delivery queue, kept in D1.
 *
 * One row in `deliveries` is one message owed to one person. Its `outcome` is
 * its state:
 *
 *   waiting:N     owed; N attempts so far; not due before `sent_at`
 *   sending:N     attempt N is under way; the claim lapses after LEASE_MS
 *   …:unsure      added to either: one attempt was never answered, so this
 *                 message may have arrived already
 *   sent          the provider took it, at `sent_at`
 *   not-followed  nothing in it for this person any more
 *   gone          the subscriber, address or device no longer exists
 *   failed:CODE   this recipient cannot be delivered to; not tried again
 *   unknown       two attempts were never answered; not tried again
 *   expired       still undelivered when it stopped being news
 *
 * Rows written before the queue existed say `claimed`, `sent`, `failed`,
 * `retry:…` or `failed:…`. None of those reads as owed, so introducing the queue
 * sends nothing old.
 *
 * Why not Cloudflare Queues: this list needs exactly-once claims per person and
 * a status anybody can query, both of which D1 already gave it, and it needs no
 * new resource to be created before the code can be deployed.
 */

import { MAX_PUSH_FAILURES, newId, nowIso, type SubscriberKind } from './queries';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A claim older than this belongs to a run that died. Longer than any run lasts. */
export const LEASE_MS = 20 * MINUTE;

/** Waits between attempts. The last one repeats until the message expires. */
const BACKOFF_MS = [5 * MINUTE, 15 * MINUTE, HOUR, 3 * HOUR, 6 * HOUR];

/**
 * The wait before the one repeat of a message nobody answered about. Long
 * enough for most outages to pass, and short of STUCK_AFTER_MS.
 */
const UNSURE_WAIT_MS = 45 * MINUTE;

/** How long each kind of message is still worth delivering. */
export const EXPIRY_MS: Record<SubscriberKind, number> = { email: 72 * HOUR, push: 24 * HOUR };

/** Events older than this are never looked at, which keeps every scan small. */
const LOOKBACK_MS = 14 * 24 * HOUR;

/** Undelivered for this long means something is wrong, not merely busy. */
export const STUCK_AFTER_MS = HOUR;

export interface DeliveryRow {
  id: string;
  event_id: string;
  subscriber_kind: SubscriberKind;
  subscriber_id: string;
  channel: string;
  sent_at: string;
  outcome: string;
}

export interface Claimed {
  row: DeliveryRow;
  /** Which attempt this is, from 1. */
  attempt: number;
  /** An earlier attempt was never answered, or the run making it died: it may have arrived. */
  unsure: boolean;
  /** That is true of two earlier attempts, so another is one too many. */
  spent: boolean;
}

const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

/** A confirmation or a settings link. Its event is that one message. */
const TO_ONE_PERSON = `d.channel IN ('confirm', 'manage')`;

const OWED = `(d.outcome LIKE 'waiting:%' OR d.outcome LIKE 'sending:%')`;

/**
 * True only inside the batch whose own INSERT created the event. A repeat finds
 * the first one's timestamp and queues nobody, including people who signed up
 * in between.
 */
const EVENT_IS_OURS = `EXISTS (SELECT 1 FROM events WHERE id = ?1 AND created_at = ?2)`;

const followsOneOf = (kind: SubscriberKind) =>
  `EXISTS (SELECT 1 FROM follows f
            WHERE f.subscriber_kind = '${kind}' AND f.subscriber_id = s.id
              AND f.model_id IN (SELECT value FROM json_each(?3)))`;

/**
 * Record a change and everyone owed a message about it, together or not at all.
 *
 * Returns false when this event has been seen before.
 */
export async function recordEvent(
  db: D1Database,
  id: string,
  payload: string,
  modelIds: string[],
): Promise<boolean> {
  const at = nowIso();
  const models = JSON.stringify(modelIds);
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO events (id, created_at, payload, model_ids) VALUES (?1, ?2, ?4, ?3)
         ON CONFLICT(id) DO NOTHING`,
      )
      .bind(id, at, models, payload),
    db
      .prepare(
        `INSERT INTO deliveries (id, event_id, subscriber_kind, subscriber_id, channel, sent_at, outcome)
         SELECT ?1 || ':email:' || s.id || ':instant', ?1, 'email', s.id, 'instant', ?2, 'waiting:0'
           FROM email_subscribers s
          WHERE s.status = 'active' AND s.cadence = 'instant' AND ${EVENT_IS_OURS}
            AND (s.scope = 'all' OR ${followsOneOf('email')})
         ON CONFLICT(id) DO NOTHING`,
      )
      .bind(id, at, models),
    db
      .prepare(
        `INSERT INTO deliveries (id, event_id, subscriber_kind, subscriber_id, channel, sent_at, outcome)
         SELECT ?1 || ':push:' || s.id || ':push', ?1, 'push', s.id, 'push', ?2, 'waiting:0'
           FROM push_subscriptions s
          WHERE s.failure_count < ${MAX_PUSH_FAILURES} AND ${EVENT_IS_OURS}
            AND (s.scope = 'all' OR ${followsOneOf('push')})
         ON CONFLICT(id) DO NOTHING`,
      )
      .bind(id, at, models),
  ]);
  return (inserted.meta.changes ?? 0) > 0;
}

/**
 * Queue a digest and retire the events it covers, together or not at all.
 *
 * The digest is an event of its own (already digested, so no later digest
 * includes it), which is what lets a failed send be tried again days later from
 * the same contents.
 */
export async function recordDigest(
  db: D1Database,
  id: string,
  payload: string,
  eventIds: string[],
): Promise<boolean> {
  // The second half covers a digest sent by the version before the queue,
  // which left deliveries but no event.
  const seen = await db
    .prepare(
      `SELECT 1 AS seen FROM events WHERE id = ?1
       UNION ALL SELECT 1 FROM deliveries WHERE event_id = ?1 LIMIT 1`,
    )
    .bind(id)
    .first();
  if (seen) return false;

  const at = nowIso();
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO events (id, created_at, payload, model_ids, digested_at) VALUES (?1, ?2, ?3, '[]', ?2)
         ON CONFLICT(id) DO NOTHING`,
      )
      .bind(id, at, payload),
    db
      .prepare(
        `INSERT INTO deliveries (id, event_id, subscriber_kind, subscriber_id, channel, sent_at, outcome)
         SELECT ?1 || ':email:' || s.id || ':weekly', ?1, 'email', s.id, 'weekly', ?2, 'waiting:0'
           FROM email_subscribers s
          WHERE s.status = 'active' AND s.cadence = 'weekly' AND ${EVENT_IS_OURS}
         ON CONFLICT(id) DO NOTHING`,
      )
      .bind(id, at),
    db
      .prepare(
        `UPDATE events SET digested_at = ?2
          WHERE digested_at IS NULL AND ${EVENT_IS_OURS} AND id IN (SELECT value FROM json_each(?3))`,
      )
      .bind(id, at, JSON.stringify(eventIds)),
  ]);
  return (inserted.meta.changes ?? 0) > 0;
}

/**
 * Queue one email to one person that is not about a price: the confirmation
 * they asked for, or a link to their settings.
 *
 * It goes through the queue so that a mail service having a bad minute delays
 * it instead of losing it.
 */
export async function recordMail(
  db: D1Database,
  subscriberId: string,
  mail: 'confirm' | 'manage',
): Promise<void> {
  const id = `mail-${newId()}`;
  const at = nowIso();
  await db.batch([
    db
      .prepare(
        `INSERT INTO events (id, created_at, payload, model_ids, digested_at) VALUES (?, ?, ?, '[]', ?)`,
      )
      .bind(id, at, JSON.stringify({ mail }), at),
    db
      .prepare(
        `INSERT INTO deliveries (id, event_id, subscriber_kind, subscriber_id, channel, sent_at, outcome)
         VALUES (?, ?, 'email', ?, ?, ?, 'waiting:0')`,
      )
      .bind(`${id}:email`, id, subscriberId, mail, at),
  ]);
}

/**
 * The next messages to send.
 *
 * Push goes to devices that have worked before, longest-standing first, so a
 * flood of junk sign-ups queues behind real subscribers instead of ahead. For
 * the same reason email about prices goes before email that anybody can cause
 * by filling in the form, and first attempts go before repeats.
 */
export async function dueDeliveries(
  db: D1Database,
  kind: SubscriberKind,
  limit: number,
): Promise<DeliveryRow[]> {
  const order =
    kind === 'push'
      ? 's.last_success_at IS NULL, s.created_at'
      : `${TO_ONE_PERSON}, CAST(substr(d.outcome, 9) AS INTEGER), d.sent_at, s.confirmed_at`;
  const table = kind === 'push' ? 'push_subscriptions' : 'email_subscribers';
  const { results } = await db
    .prepare(
      `SELECT d.* FROM events e
         JOIN deliveries d ON d.event_id = e.id
         LEFT JOIN ${table} s ON s.id = d.subscriber_id
        WHERE e.created_at >= ?1 AND d.subscriber_kind = '${kind}'
          AND ((d.outcome LIKE 'waiting:%' AND d.sent_at <= ?2)
            OR (d.outcome LIKE 'sending:%' AND d.sent_at <= ?3))
        ORDER BY ${order}
        LIMIT ?4`,
    )
    .bind(ago(LOOKBACK_MS), nowIso(), ago(LEASE_MS), limit)
    .all<DeliveryRow>();
  return results;
}

const UNSURE = ':unsure';

const attemptsIn = (outcome: string): number => Number(outcome.split(':')[1]) || 0;

/**
 * Take one message to send. Null means another run has it.
 *
 * Compares the state it read as it writes the new one, so of two runs holding
 * the same row exactly one wins.
 */
export async function claim(db: D1Database, row: DeliveryRow): Promise<Claimed | null> {
  const attempt = attemptsIn(row.outcome) + 1;
  const lapsed = row.outcome.startsWith('sending:');
  const marked = row.outcome.endsWith(UNSURE);
  const unsure = lapsed || marked;
  const at = nowIso();
  const result = await db
    .prepare('UPDATE deliveries SET outcome = ?, sent_at = ? WHERE id = ? AND outcome = ? AND sent_at = ?')
    .bind(`sending:${attempt}${unsure ? UNSURE : ''}`, at, row.id, row.outcome, row.sent_at)
    .run();
  return (result.meta.changes ?? 0) > 0 ? { row, attempt, unsure, spent: lapsed && marked } : null;
}

export async function settle(db: D1Database, claimed: Claimed, outcome: string): Promise<void> {
  await db
    .prepare('UPDATE deliveries SET outcome = ?, sent_at = ? WHERE id = ?')
    .bind(outcome, nowIso(), claimed.row.id)
    .run();
}

/** Put a message back after a try that did not work, due after a growing wait. */
export async function retryLater(db: D1Database, claimed: Claimed): Promise<void> {
  const wait = BACKOFF_MS[Math.min(claimed.attempt, BACKOFF_MS.length) - 1];
  await putBack(db, claimed, claimed.attempt, wait);
}

/**
 * After an attempt nobody answered: once more, later, and then never again.
 * Returns whether it will be tried again.
 */
export async function retryOnce(db: D1Database, claimed: Claimed): Promise<boolean> {
  if (claimed.unsure) {
    await settle(db, claimed, 'unknown');
    return false;
  }
  await putBack(db, { ...claimed, unsure: true }, claimed.attempt, UNSURE_WAIT_MS);
  return true;
}

/** Put a message back as if never tried: the fault was ours, not this message's. */
export async function release(db: D1Database, claimed: Claimed): Promise<void> {
  await putBack(db, claimed, claimed.attempt - 1, BACKOFF_MS[0]);
}

async function putBack(db: D1Database, claimed: Claimed, attempts: number, wait: number): Promise<void> {
  await db
    .prepare('UPDATE deliveries SET outcome = ?, sent_at = ? WHERE id = ?')
    .bind(
      `waiting:${attempts}${claimed.unsure ? UNSURE : ''}`,
      new Date(Date.now() + wait).toISOString(),
      claimed.row.id,
    )
    .run();
}

/** Give up on messages that are no longer news. Returns how many. */
export async function expireOld(db: D1Database): Promise<number> {
  let expired = 0;
  for (const kind of ['email', 'push'] as const) {
    const result = await db
      .prepare(
        `UPDATE deliveries AS d SET outcome = 'expired', sent_at = ?1
          WHERE d.subscriber_kind = '${kind}' AND ${OWED}
            AND d.event_id IN (SELECT id FROM events WHERE created_at >= ?2 AND created_at < ?3)`,
      )
      .bind(nowIso(), ago(LOOKBACK_MS), ago(EXPIRY_MS[kind]))
      .run();
    expired += result.meta.changes ?? 0;
  }
  return expired;
}

/** Stamp events whose every message has reached an end state. */
export async function closeFinishedEvents(db: D1Database): Promise<void> {
  await db
    .prepare(
      `UPDATE events SET instant_sent_at = ?1
        WHERE instant_sent_at IS NULL AND created_at >= ?2
          AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.event_id = events.id AND ${OWED})`,
    )
    .bind(nowIso(), ago(LOOKBACK_MS))
    .run();
}

export interface QueueHealth {
  /** Messages have been owed for longer than STUCK_AFTER_MS, or are being refused. */
  stuck: Record<SubscriberKind, boolean>;
  /** Messages were given up on in the last three days. */
  expired: Record<SubscriberKind, boolean>;
  /** In the last day an email got no answer twice, so nobody knows whether it arrived. */
  unanswered: boolean;
}

/**
 * Is each channel getting messages out?
 *
 * Judged one event at a time, by whether more of its messages failed than
 * arrived. One dead device or one odd address is ordinary and must not raise an
 * alarm; a whole event going nowhere must. Late email needs less: the provider
 * takes mail for every address or for none, so a second late one is a sign.
 *
 * Mail to one person is left out. Any stranger can cause it with a made-up
 * address, which would raise a public alarm and hide a real one behind it.
 */
export async function queueHealth(db: D1Database): Promise<QueueHealth> {
  const { results } = await db
    .prepare(
      `SELECT d.subscriber_kind AS kind,
              SUM(d.outcome = 'sent') AS sent,
              SUM(${OWED} AND e.created_at < ?2) AS late,
              SUM(d.outcome IN ('failed:rejected', 'failed:bounce', 'unknown')) AS failed,
              SUM(d.outcome = 'unknown' AND d.sent_at >= ?4) AS unanswered,
              SUM(d.outcome = 'expired') AS expired,
              MAX(d.sent_at) >= ?3 AS recent
         FROM events e JOIN deliveries d ON d.event_id = e.id
        WHERE e.created_at >= ?1 AND NOT ${TO_ONE_PERSON}
        GROUP BY e.id, d.subscriber_kind`,
    )
    .bind(ago(LOOKBACK_MS), ago(STUCK_AFTER_MS), ago(72 * HOUR), ago(24 * HOUR))
    .all<{
      kind: SubscriberKind;
      sent: number;
      late: number;
      failed: number;
      unanswered: number;
      expired: number;
      recent: number;
    }>();
  const some = (kind: SubscriberKind, test: (event: (typeof results)[number]) => boolean) =>
    results.some((event) => event.kind === kind && test(event));
  return {
    stuck: {
      email: some(
        'email',
        (e) => e.late > (e.sent > 0 ? 1 : 0) || (e.recent === 1 && e.failed > 1 && e.failed > e.sent),
      ),
      push: some('push', (e) => e.late > e.sent),
    },
    expired: {
      email: some('email', (e) => e.recent === 1 && e.expired > (e.sent > 0 ? 1 : 0)),
      push: some('push', (e) => e.recent === 1 && e.expired > e.sent),
    },
    unanswered: some('email', (e) => e.unanswered > 0),
  };
}

/**
 * What push has shown it can do, as opposed to whether it is switched on.
 *
 *   working   the last alert that was settled reached at least one device, or
 *             a device has taken a message since
 *   failing   it reached none
 *   unproven  no device on the list has ever taken a message
 *
 * `/health` once said push was fine while every attempt ever made had failed.
 */
export type PushRecord = 'working' | 'failing' | 'unproven';

export async function pushRecord(db: D1Database): Promise<PushRecord> {
  const last = await db
    .prepare(
      `SELECT SUM(d.outcome = 'sent') AS sent, MAX(d.sent_at) AS at
         FROM events e JOIN deliveries d ON d.event_id = e.id
        WHERE e.created_at >= ?1 AND d.subscriber_kind = 'push' AND d.sent_at >= ?1
          AND (d.outcome IN ('sent', 'expired') OR d.outcome LIKE 'failed%' OR d.outcome LIKE 'retry%')
        GROUP BY e.id ORDER BY e.created_at DESC LIMIT 1`,
    )
    .bind(ago(EXPIRY_MS.push + 72 * HOUR))
    .first<{ sent: number; at: string }>();
  const worked = await db
    .prepare('SELECT MAX(last_success_at) AS at FROM push_subscriptions')
    .first<{ at: string | null }>();
  if (last && last.sent === 0 && (worked?.at ?? '') <= last.at) return 'failing';
  return last?.sent || worked?.at ? 'working' : 'unproven';
}

/** The days alerts last worked. Days, because a public page needs no more. */
export async function lastDeliveries(
  db: D1Database,
): Promise<{ email: string | null; push: string | null; digest: string | null }> {
  const row = await db
    .prepare(
      `SELECT (SELECT MAX(last_sent_at) FROM email_subscribers) AS email,
              (SELECT MAX(last_success_at) FROM push_subscriptions) AS push,
              (SELECT MAX(created_at) FROM events WHERE created_at >= ?1 AND id LIKE 'digest-%') AS digest`,
    )
    .bind(ago(LOOKBACK_MS))
    .first<{ email: string | null; push: string | null; digest: string | null }>();
  const day = (iso: string | null | undefined) => iso?.slice(0, 10) ?? null;
  return { email: day(row?.email), push: day(row?.push), digest: day(row?.digest) };
}

/** Delivery records and the changes behind them are kept for a year. */
export async function pruneDeliveryLog(db: D1Database, keepDays = 365): Promise<void> {
  const cutoff = ago(keepDays * 24 * HOUR);
  await db.batch([
    db.prepare('DELETE FROM deliveries WHERE sent_at < ?').bind(cutoff),
    db.prepare('DELETE FROM events WHERE created_at < ?').bind(cutoff),
  ]);
}
