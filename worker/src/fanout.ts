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
 *   - The provider never answered: it may have sent the message. Try once more,
 *     then stop and tell the owner.
 *   - The provider refuses *us*: stop the run, blame nobody, keep everything
 *     owed. `alarm.ts` tells the owner if it lasts.
 *
 * Some refusals fit both the first and the last. Then the other mail in the same
 * run decides: if it is being accepted, it is this one; if not, it is us.
 *
 * A message is claimed before it is sent. If a run dies in the gap between the
 * provider accepting a message and the result being written down, that message
 * is sent a second time once the claim lapses, and never a third: repeating one
 * alert is better than dropping it, and repeating it all day is not.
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
  retryOnce,
  settle,
  type Claimed,
  type DeliveryRow,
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
  type PushSubscriptionRow,
} from './db/queries';
import { createTransport, type EmailTransport } from './email/transport';
import {
  renderConfirmation,
  renderDigest,
  renderInstantAlert,
  renderManageLink,
  type Links,
  type RenderedEmail,
} from './email/render';
import { buildNotificationPayload, sendPush } from './push/send';
import { issueToken } from './lib/tokens';
import {
  readCatalogStatus,
  readEndingPromotions,
  type CatalogStatus,
  type EndingPromotion,
} from './catalog-status';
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

/** More refusals than this, with nothing accepted after them, and the fault may be ours. */
const MAX_REFUSED_AT_THE_END = 3;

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
  /** Absent from digests stored before this was added. */
  ending?: EndingPromotion[];
}

/** An email about the subscription itself, which one person asked for. */
interface StoredMail {
  mail: 'confirm' | 'manage';
}

type Contents =
  | { kind: 'change'; set: ChangeSet }
  | { kind: 'digest'; digest: StoredDigest; sets: ChangeSet[] }
  | { kind: 'mail'; mail: StoredMail['mail'] };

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

    const attempt = async (row: DeliveryRow) => {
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
    };

    // One email at a time until the provider takes one. While it is down that
    // puts a single message in doubt instead of a dozen.
    let next = 0;
    while (kind === 'email' && counts.sent === 0 && next < page.length && !stopped()) {
      await attempt(page[next]);
      next += 1;
    }
    await mapWithConcurrency(page.slice(next), CONCURRENCY, attempt);
  }
}

async function loadContents(env: Env, eventId: string): Promise<Contents | null> {
  const [row] = await eventsById(env.DB, [eventId]);
  if (!row) return null;
  const parsed = JSON.parse(row.payload) as ChangeSet | StoredDigest | StoredMail;
  if ('mail' in parsed) return { kind: 'mail', mail: parsed.mail };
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
  const refused: { claimed: Claimed; code: number; device: PushSubscriptionRow }[] = [];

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
        refused.push({ claimed, code: outcome.code, device: subscription });
        if (counts.sent === 0 && refused.length >= GIVE_UP_AFTER) {
          counts.fault = `push services refuse us (HTTP ${outcome.code})`;
        }
        return;
      case 'unusable':
        // Keys that are not keys never become keys, so there is nothing to wait for.
        counts.dropped += 1;
        await deletePushSubscription(env.DB, subscription.endpoint);
        await settle(env.DB, claimed, 'failed:keys');
    }
  });

  // A push service answers 403 both when our key is wrong and when one device
  // signed up under a different key. Other devices tell them apart: if any has
  // just taken a message, it is the device. If not, nobody is blamed.
  const othersWork =
    refused.length > 0 &&
    (await pushWorkedSince(env.DB, new Date(Date.now() - 60 * 60 * 1000).toISOString()));
  for (const { claimed, code, device } of refused) {
    if (othersWork) {
      counts.dropped += 1;
      await recordPushFailure(env.DB, device);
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
  /** Refused in a way that can mean this address or message, or us. */
  const refused: { claimed: Claimed; order: number; reason: 'suppressed' | 'rejected' }[] = [];
  let handedOver = 0;
  let lastAccepted = 0;

  await workThrough(env, 'email', deadline, counts, async (claimed, contents) => {
    if (claimed.spent) {
      counts.dropped += 1;
      await settle(env.DB, claimed, 'unknown');
      return;
    }
    const subscriber = await findEmailById(env.DB, claimed.row.subscriber_id);
    // The confirmation is the one email an address gets before it is confirmed.
    const wanted = contents.kind === 'mail' && contents.mail === 'confirm' ? 'pending' : 'active';
    if (!subscriber || subscriber.status !== wanted) {
      counts.dropped += 1;
      await settle(env.DB, claimed, 'gone');
      return;
    }

    const message =
      contents.kind === 'mail'
        ? await composeMail(env, subscriber, contents.mail)
        : subscriber.cadence === claimed.row.channel && (await compose(env, subscriber, contents));
    if (!message) {
      counts.skipped += 1;
      await settle(env.DB, claimed, 'not-followed');
      return;
    }

    handedOver += 1;
    const order = handedOver;
    const result = await transport.send(message);
    if (result.ok) {
      counts.sent += 1;
      lastAccepted = Math.max(lastAccepted, order);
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
      case 'suppressed':
      case 'rejected':
        refused.push({ claimed, order, reason: result.reason });
        if (counts.sent === 0 && refused.length >= GIVE_UP_AFTER) {
          counts.fault = `the email provider refuses everything (${result.detail})`;
        }
        return;
      case 'unanswered':
        if (await retryOnce(env.DB, claimed)) counts.retry += 1;
        else counts.dropped += 1;
        // The next run starts with somebody else's message.
        if (counts.sent === 0) counts.fault = `the email provider does not answer (${result.detail})`;
        return;
      case 'busy':
        counts.retry += 1;
        await retryLater(env.DB, claimed);
    }
  });

  // Cloudflare gives one code for "this reader is suppressed" and "your sender
  // address is suppressed", and refuses a bad message and a broken account alike.
  // Mail handed over later and accepted settles it. So does a run that worked and
  // ended with just a refusal or two; more than that at the end looks like us
  // being cut off halfway. Otherwise nobody is blamed, the alerts stay owed, and
  // `queueHealth` raises the alarm within the hour.
  const atTheEnd = refused.filter(({ order }) => order > lastAccepted).length;
  const endedWell = atTheEnd <= MAX_REFUSED_AT_THE_END && counts.sent >= atTheEnd;
  for (const { claimed, order, reason } of refused) {
    const othersWork = lastAccepted > order || (counts.sent > 0 && endedWell);
    if (othersWork && reason === 'suppressed') {
      counts.dropped += 1;
      await recordEmailBounce(env.DB, claimed.row.subscriber_id);
      await settle(env.DB, claimed, 'failed:bounce');
    } else if (othersWork && claimed.attempt >= MAX_REJECTIONS) {
      counts.dropped += 1;
      await settle(env.DB, claimed, 'failed:rejected');
    } else {
      counts.retry += 1;
      await retryLater(env.DB, claimed);
    }
  }
  return counts;
}

/** The mail one subscriber gets for one event, or null when none of it is for them. */
async function compose(env: Env, subscriber: EmailSubscriber, contents: Exclude<Contents, { kind: 'mail' }>) {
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
    const followed =
      subscriber.scope === 'all' ? null : new Set(await getFollows(env.DB, 'email', subscriber.id));
    const ending = (contents.digest.ending ?? []).filter(({ modelId }) => !followed || followed.has(modelId));
    render = (links) => renderDigest(visible, links, contents.digest.status, ending);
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

/** An email about the subscription itself. It carries no unsubscribe link: it is not a mailing. */
async function composeMail(env: Env, subscriber: EmailSubscriber, mail: StoredMail['mail']) {
  let rendered: RenderedEmail;
  if (mail === 'confirm') {
    const token = await issueToken(requireSecret(env, 'TOKEN_SECRET'), 'confirm', subscriber.id);
    const followed =
      subscriber.scope === 'all' ? null : (await getFollows(env.DB, 'email', subscriber.id)).length;
    rendered = renderConfirmation(
      `${alertsApiUrl(env, 'v1/email/confirm')}?t=${encodeURIComponent(token)}`,
      siteUrl(env),
      followed === null
        ? 'any text, image or video model changes price'
        : `${followed === 1 ? 'the model' : `any of the ${followed} models`} you follow changes price`,
    );
  } else {
    rendered = renderManageLink(await preferencesLink(env, subscriber.id), siteUrl(env));
  }
  const { subject, html, text } = rendered;
  return { to: subscriber.email, subject, html, text };
}

/**
 * The link that opens one subscriber's settings.
 *
 * The key goes after a `#`, a part of an address that browsers never send to a
 * server. The site takes it out of the address bar before anything else runs.
 */
export async function preferencesLink(env: Env, subscriberId: string): Promise<string> {
  const token = await issueToken(requireSecret(env, 'TOKEN_SECRET'), 'preferences', subscriberId);
  return `${siteUrl(env)}#alerts=${encodeURIComponent(token)}`;
}

async function linksFor(env: Env, subscriberId: string): Promise<Links> {
  const secret = requireSecret(env, 'TOKEN_SECRET');
  const unsubscribe = await issueToken(secret, 'unsubscribe', subscriberId);
  return {
    unsubscribeUrl: `${alertsApiUrl(env, 'v1/email/unsubscribe')}?t=${encodeURIComponent(unsubscribe)}`,
    preferencesUrl: await preferencesLink(env, subscriberId),
    siteUrl: siteUrl(env),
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
  const [status, ending] = await Promise.all([readCatalogStatus(env), readEndingPromotions(env, now)]);
  const digest: StoredDigest = { digest: true, eventIds, status, ending };
  return recordDigest(env.DB, digestIdFor(now), JSON.stringify(digest), eventIds);
}
