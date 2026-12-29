/**
 * Delivering what is owed.
 *
 * Who is owed what is decided once, in the database, when a change arrives or
 * the weekly digest falls due (`db/outbox.ts`). This file works through that
 * list: right after a change arrives, and again on a timer every few minutes,
 * so a provider outage, a crash or a list too long for one run delays a message
 * instead of losing it.
 *
 * What a failure means depends on whose fault it is, and the two must never be
 * confused. An expired key once counted against every subscriber on the list;
 * three of those retired them all.
 *
 *   - This address or device cannot be delivered to: stop trying it.
 *   - The provider is unwell, or refused this one message: try again later.
 *   - The provider refuses *us*: stop the run, blame nobody, keep everything
 *     owed. `alarm.ts` tells the owner if it lasts.
 *
 * A message is claimed before it is sent. If a run dies in the gap between the
 * provider accepting a message and the result being written down, that message
 * is sent a second time once the claim lapses: repeating one alert is better
 * than dropping it.
 */

import { describeChange, narrowTo, titleFor, type ChangeSet } from './changes';
import {
  claim,
  closeFinishedEvents,
  dueDeliveries,
  expireOld,
  recordDigest,
  release,
  retryLater,
  settle,
  type Claimed,
} from './db/outbox';
import {
  deletePushSubscription,
  eventsById,
  findEmailById,
  findPushById,
  getFollows,
  pushWorkedSince,
  recordEmailBounce,
  recordEmailSuccess,
  recordPushFailure,
  recordPushSuccess,
  undigestedEvents,
  type EmailSubscriber,
  type SubscriberKind,
} from './db/queries';
import { createTransport, type EmailTransport } from './email/transport';
import { renderDigest, renderInstantAlert, type Links, type RenderedEmail } from './email/render';
import { buildNotificationPayload, sendPush } from './push/send';
import { issueToken } from './lib/tokens';
import { readCatalogStatus, type CatalogStatus } from './catalog-status';
import { alertsApiUrl, pushEnabled, siteUrl, requireSecret, type Env } from './env';

/** How many messages are read from the queue at a time. */
const PAGE = 60;

/** Push services dislike a thundering herd; this also bounds memory. */
const CONCURRENCY = 12;

/** This many failures with nothing delivered means the trouble is not any one recipient. */
const GIVE_UP_AFTER = 10;

/** One run may make 10,000 database calls; a delivery takes about five. */
const MAX_PER_RUN = 1_500;

/** A message refused this often, while others go through, will never be accepted. */
const MAX_REJECTIONS = 3;

export interface DeliveryCounts {
  sent: number;
  /** Put back for later. */
  retry: number;
  /** Will never be delivered: the recipient is gone, or refuses mail. */
  dropped: number;
  /** Nothing in it for them any more. */
  skipped: number;
  /** Set when the run stopped because the provider refused us. Safe to log. */
  fault?: string;
}

const zero = (): DeliveryCounts => ({ sent: 0, retry: 0, dropped: 0, skipped: 0 });

/** A digest, as stored: which events it covers and what the daily check had found. */
interface StoredDigest {
  digest: true;
  eventIds: string[];
  status: CatalogStatus | null;
}

type Contents =
  { kind: 'change'; set: ChangeSet } | { kind: 'digest'; digest: StoredDigest; sets: ChangeSet[] };

// --------------------------------------------------------------- the queue

/**
 * Send everything due, until it is done or the time runs out.
 *
 * Email first, then push. After a reply Cloudflare allows thirty seconds for
 * everything together, and anybody can register a push device while an email
 * address has to be confirmed, so the list a stranger can inflate goes last.
 */
export async function deliverDue(
  env: Env,
  budgetMs: number,
): Promise<{ email: DeliveryCounts; push: DeliveryCounts }> {
  const deadline = Date.now() + budgetMs;
  await expireOld(env.DB);
  const email = await guarded(() => deliverEmail(env, deadline));
  const push = await guarded(() => deliverPush(env, deadline));
  await closeFinishedEvents(env.DB);
  return { email, push };
}

/** One channel falling over must not take the other with it. */
async function guarded(run: () => Promise<DeliveryCounts>): Promise<DeliveryCounts> {
  try {
    return await run();
  } catch {
    // No exception text: it can carry provider responses or subscriber data.
    return { ...zero(), fault: 'the run stopped unexpectedly' };
  }
}

/** Work through one channel's due messages, `CONCURRENCY` at a time. */
async function workThrough(
  env: Env,
  kind: SubscriberKind,
  deadline: number,
  counts: DeliveryCounts,
  deliver: (claimed: Claimed, contents: Contents) => Promise<void>,
): Promise<void> {
  const contents = new Map<string, Promise<Contents | null>>();
  let taken = 0;
  const stopped = () => counts.fault !== undefined || Date.now() >= deadline || taken >= MAX_PER_RUN;

  while (!stopped()) {
    const page = await dueDeliveries(env.DB, kind, PAGE);
    if (page.length === 0) return;

    await mapWithConcurrency(page, CONCURRENCY, async (row) => {
      if (stopped()) return;
      taken += 1;
      const claimed = await claim(env.DB, row);
      if (!claimed) return;
      try {
        if (!contents.has(row.event_id)) contents.set(row.event_id, loadContents(env, row.event_id));
        const loaded = await contents.get(row.event_id)!;
        if (!loaded) {
          counts.dropped += 1;
          await settle(env.DB, claimed, 'gone');
          return;
        }
        await deliver(claimed, loaded);
      } catch {
        // Still claimed. The claim lapses and a later run tries it again.
        counts.retry += 1;
        console.warn(`${kind} delivery interrupted`);
      }
      if (counts.sent === 0 && counts.retry >= GIVE_UP_AFTER) counts.fault ??= 'nothing is being accepted';
    });
  }
}

async function loadContents(env: Env, eventId: string): Promise<Contents | null> {
  const [row] = await eventsById(env.DB, [eventId]);
  if (!row) return null;
  const parsed = JSON.parse(row.payload) as ChangeSet | StoredDigest;
  if (!('digest' in parsed)) return { kind: 'change', set: parsed };
  return { kind: 'digest', digest: parsed, sets: parseSets(await eventsById(env.DB, parsed.eventIds)) };
}

function parseSets(rows: { id: string; payload: string }[]): ChangeSet[] {
  const sets: ChangeSet[] = [];
  for (const row of rows) {
    try {
      sets.push(JSON.parse(row.payload) as ChangeSet);
    } catch {
      console.warn(`event ${row.id} has an unparseable payload; skipping it`);
    }
  }
  return sets;
}

async function mapWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = new Array(Math.min(limit, items.length)).fill(null).map(async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

// ------------------------------------------------------------------ push

async function deliverPush(env: Env, deadline: number): Promise<DeliveryCounts> {
  const counts = zero();
  if (!pushEnabled(env)) return { ...counts, fault: 'push keys are not set' };
  const vapid = {
    publicKey: env.VAPID_PUBLIC_KEY!,
    privateKey: env.VAPID_PRIVATE_KEY!,
    subject: env.VAPID_SUBJECT,
  };
  /** Refused in a way that can mean our key or our message, or just this device. */
  const refused: { claimed: Claimed; code: number }[] = [];

  await workThrough(env, 'push', deadline, counts, async (claimed, contents) => {
    const subscription = await findPushById(env.DB, claimed.row.subscriber_id);
    if (!subscription || contents.kind !== 'change') {
      counts.dropped += 1;
      await settle(env.DB, claimed, 'gone');
      return;
    }
    // Built per person, like the email: somebody following one model is told
    // about that model, not handed the total for the whole catalog.
    const visible = await narrowed(env, 'push', subscription, contents.set);
    if (visible.changes.length === 0) {
      counts.skipped += 1;
      await settle(env.DB, claimed, 'not-followed');
      return;
    }

    const outcome = await sendPush(subscription, pushPayload(env, contents.set.eventId, visible), vapid);
    switch (outcome.status) {
      case 'sent':
        counts.sent += 1;
        await recordPushSuccess(env.DB, subscription.id);
        await settle(env.DB, claimed, 'sent');
        return;
      case 'gone':
        counts.dropped += 1;
        await deletePushSubscription(env.DB, subscription.endpoint);
        await settle(env.DB, claimed, 'gone');
        return;
      case 'retry':
        counts.retry += 1;
        await retryLater(env.DB, claimed);
        return;
      case 'refused':
        refused.push({ claimed, code: outcome.code });
        if (counts.sent === 0 && refused.length >= GIVE_UP_AFTER) {
          counts.fault = `push services refuse us (HTTP ${outcome.code})`;
        }
        return;
      case 'unusable':
        counts.dropped += 1;
        await recordPushFailure(env.DB, subscription.id);
        await settle(env.DB, claimed, 'failed:keys');
    }
  });

  // A push service answers 403 both when our key is wrong and when one device
  // signed up under a different key. Other devices tell them apart: if any has
  // just taken a message, it is the device. If not, nobody is blamed.
  const othersWork =
    refused.length > 0 &&
    (await pushWorkedSince(env.DB, new Date(Date.now() - 60 * 60 * 1000).toISOString()));
  for (const { claimed, code } of refused) {
    if (othersWork) {
      counts.dropped += 1;
      await recordPushFailure(env.DB, claimed.row.subscriber_id);
      await settle(env.DB, claimed, `failed:${code}`);
    } else {
      counts.retry += 1;
      await retryLater(env.DB, claimed);
    }
  }
  return counts;
}

/** The most changes a notification lists by name before counting the rest. */
const PUSH_LINES = 4;

export function pushPayload(env: Env, eventId: string, set: ChangeSet): string {
  const lines = set.changes.slice(0, PUSH_LINES).map(describeChange);
  const more = set.changes.length - lines.length;
  return buildNotificationPayload({
    title: titleFor(set),
    body: more > 0 ? `${lines.join('\n')}\nand ${more} more` : lines.join('\n'),
    url: siteUrl(env),
    // Same tag replaces an unread notification rather than stacking a second
    // one on the lock screen for the same underlying event.
    tag: `promptspend-${eventId.slice(0, 24)}`,
  });
}

/** What of this change set one subscriber asked to hear about. */
async function narrowed(
  env: Env,
  kind: SubscriberKind,
  subscriber: { id: string; scope: string },
  set: ChangeSet,
): Promise<ChangeSet> {
  return narrowTo(set, subscriber.scope === 'all' ? null : await getFollows(env.DB, kind, subscriber.id));
}

// ----------------------------------------------------------------- email

async function deliverEmail(env: Env, deadline: number): Promise<DeliveryCounts> {
  const counts = zero();
  let transport: EmailTransport;
  try {
    transport = createTransport(env);
  } catch {
    return { ...counts, fault: 'email sending is not configured' };
  }

  await workThrough(env, 'email', deadline, counts, async (claimed, contents) => {
    const subscriber = await findEmailById(env.DB, claimed.row.subscriber_id);
    if (!subscriber || subscriber.status !== 'active') {
      counts.dropped += 1;
      await settle(env.DB, claimed, 'gone');
      return;
    }

    const message = subscriber.cadence === claimed.row.channel && (await compose(env, subscriber, contents));
    if (!message) {
      counts.skipped += 1;
      await settle(env.DB, claimed, 'not-followed');
      return;
    }

    const result = await transport.send(message);
    if (result.ok) {
      counts.sent += 1;
      await recordEmailSuccess(env.DB, subscriber.id);
      await settle(env.DB, claimed, 'sent');
      return;
    }
    console.warn(`email delivery failed: ${result.reason} ${result.detail}`);
    switch (result.reason) {
      case 'recipient':
        counts.dropped += 1;
        await recordEmailBounce(env.DB, subscriber.id);
        await settle(env.DB, claimed, 'failed:bounce');
        return;
      case 'service':
        counts.fault = `the email provider refuses us (${result.detail})`;
        counts.retry += 1;
        await release(env.DB, claimed);
        return;
      case 'rejected':
        if (claimed.attempt >= MAX_REJECTIONS) {
          counts.dropped += 1;
          await settle(env.DB, claimed, 'failed:rejected');
          return;
        }
        counts.retry += 1;
        await retryLater(env.DB, claimed);
        return;
      case 'busy':
        counts.retry += 1;
        await retryLater(env.DB, claimed);
    }
  });
  return counts;
}

/** The mail one subscriber gets for one event, or null when none of it is for them. */
async function compose(env: Env, subscriber: EmailSubscriber, contents: Contents) {
  let render: (links: Links) => RenderedEmail;
  if (contents.kind === 'change') {
    const visible = await narrowed(env, 'email', subscriber, contents.set);
    if (visible.changes.length === 0) return null;
    render = (links) => renderInstantAlert(visible, links);
  } else {
    // A quiet week still sends. A digest that only arrives when something
    // happened looks exactly like one that has silently broken.
    const visible: ChangeSet[] = [];
    for (const set of contents.sets) visible.push(await narrowed(env, 'email', subscriber, set));
    render = (links) => renderDigest(visible, links, contents.digest.status);
  }

  const links = await linksFor(env, subscriber.id);
  const { subject, html, text } = render(links);
  return {
    to: subscriber.email,
    subject,
    html,
    text,
    headers: {
      // RFC 8058. Gmail and Yahoo require working one-click unsubscribe from
      // bulk senders, and without both headers together the button does not
      // appear at all.
      'List-Unsubscribe': `<${links.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      // RFC 2919 wants a domain-scoped identifier, not a bare label — mail
      // clients group and filter on this, so it has to be globally unique.
      'List-Id': 'PromptSpend price alerts <alerts.promptspend.com>',
    },
  };
}

async function linksFor(env: Env, subscriberId: string): Promise<Links> {
  const secret = requireSecret(env, 'TOKEN_SECRET');
  const unsubscribe = await issueToken(secret, 'unsubscribe', subscriberId);
  const preferences = await issueToken(secret, 'preferences', subscriberId);
  const site = siteUrl(env);
  return {
    unsubscribeUrl: `${alertsApiUrl(env, 'v1/email/unsubscribe')}?t=${encodeURIComponent(unsubscribe)}`,
    preferencesUrl: `${site}?alerts=${encodeURIComponent(preferences)}`,
    siteUrl: site,
  };
}

// ---------------------------------------------------------------- digest

/** The weekly digest goes out on Mondays from this hour, UTC. */
const DIGEST_HOUR_UTC = 14;

/** Whether this is a moment by which this week's digest should exist. */
export function digestIsDue(now: Date): boolean {
  return now.getUTCDay() === 1 && now.getUTCHours() >= DIGEST_HOUR_UTC;
}

export const digestIdFor = (now: Date): string => `digest-${now.toISOString().slice(0, 10)}`;

/**
 * Queue this week's digest, unless it has been.
 *
 * Built from the events of the past week rather than from a fresh diff, so a
 * subscriber sees every move including ones later reversed: "it went up and
 * came back down" is information, and a week-on-week comparison would hide it.
 */
export async function queueDigest(env: Env, now: Date): Promise<boolean> {
  const eventIds = (await undigestedEvents(env.DB)).map((event) => event.id);
  const digest: StoredDigest = { digest: true, eventIds, status: await readCatalogStatus(env) };
  return recordDigest(env.DB, digestIdFor(now), JSON.stringify(digest), eventIds);
}
