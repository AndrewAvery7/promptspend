/**
 * PromptSpend alerts API.
 *
 * Everything the browser and the pricing pipeline talk to. The routing is a
 * switch rather than a framework: there are a dozen endpoints, and a router
 * dependency would be more code than the thing it routes.
 */

import { emailEnabled, pushEnabled, requireSecret, siteUrl, tokenSecrets, type Env } from './env';
import {
  HttpError,
  badRequest,
  corsHeaders,
  hashClientIp,
  json,
  noContent,
  notFound,
  pseudonym,
  readJson,
  tooManyRequests,
  unauthorized,
} from './lib/http';
import { issueToken, verifyToken } from './lib/tokens';
import { verifySignature } from './lib/signature';
import { verifyTurnstile } from './lib/turnstile';
import { createManageCode, hashManageCode, manageCodeMatches, parseManageCode } from './lib/manage-code';
import {
  requireCadence,
  requireEmail,
  requireModelIds,
  requirePushEndpoint,
  requireScope,
  requireSubscriptionKeys,
} from './lib/validate';
import {
  MAX_PUSH_FAILURES,
  MAX_CODE_GUESSES,
  activateEmail,
  activateLaunch,
  deleteEmailManageCode,
  deletePushSubscription,
  findEmailByAddress,
  findEmailById,
  findLaunchById,
  findPushByEndpoint,
  getFollows,
  latestEmailManageCode,
  pruneEmailManageCodes,
  prunePendingLaunch,
  prunePendingSubscribers,
  pruneRateLimits,
  recordPushSuccess,
  renewPushSubscription,
  savePushChoices,
  setFollows,
  setsSince,
  spendManageCodeGuess,
  storeEmailManageCode,
  unsubscribeEmail,
  unsubscribeLaunch,
  updateEmailPreferences,
  upsertPendingEmail,
  upsertPushSubscription,
  usedUp,
  withinRateLimit,
  type EmailSubscriber,
} from './db/queries';
import { changedModelIds, validateChangeSet, withoutRepeats, type ChangeSet } from './changes';
import { createTransport } from './email/transport';
import { renderManageCode } from './email/render';
import { buildNotificationPayload, sendPush, type PushTarget } from './push/send';
import {
  lastDeliveries,
  pruneDeliveryLog,
  pushRecord,
  queueHealth,
  recordEvent,
  recordMail,
} from './db/outbox';
import { deliverDue, digestIsDue, preferencesLink, queueDigest } from './fanout';
import { SIGNUP_TOTAL, pushKeysProblem, runDeliveryAlarm } from './alarm';
import {
  confirmLaunchPage,
  confirmLaunchUnsubscribePage,
  confirmSubscriptionPage,
  confirmUnsubscribePage,
  expiredLinkPage,
  launchConfirmedPage,
  launchUnsubscribedPage,
  page,
  unsubscribedPage,
} from './pages';
import { mobileTurnstilePage } from './turnstile-page';
import { appErrorKey, countAppError, runAppErrorWatch } from './app-errors';
import { runNotifyWatch, runSyncWatch } from './sync-watch';

/** These two must match their entries in wrangler.jsonc `triggers.crons` exactly. */
const WATCH_CRON = '17 7,9,13,19 * * *';
const DELIVERY_CRON = '*/5 * * * *';
const DELIVERY_EVERY_MINUTES = 5;

/** Cloudflare stops background work thirty seconds after a reply. */
const AFTER_REPLY_BUDGET_MS = 20_000;
/** Done before the next timer starts another run. */
const TIMER_BUDGET_MS = 4 * 60_000;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await route(request, env, ctx);
    } catch (cause) {
      if (cause instanceof HttpError) {
        if (cause.detail) console.warn(`${cause.status} ${cause.message} — ${cause.detail}`);
        return json({ error: cause.message }, request, env, cause.status);
      }
      // Never surface an internal message: it can carry a binding name, a
      // query fragment, or a piece of a secret.
      console.error('unhandled error', cause);
      return json({ error: 'Something went wrong on our side.' }, request, env, 500);
    }
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const now = new Date(event.scheduledTime);
    // Each job stands alone: trouble with one never stops another.
    const run = (label: string, job: () => Promise<unknown>) =>
      ctx.waitUntil(
        background(label, async () => {
          const result = await job();
          if (result !== undefined) console.log(`${label}: ${JSON.stringify(result)}`);
        }),
      );

    if (event.cron === WATCH_CRON) {
      run('sync watch', () => runSyncWatch(env, now));
      run('alert check watch', () => runNotifyWatch(env, now));
      run('cleanup', () => cleanUp(env));
      run('app error watch', () => runAppErrorWatch(env));
      return;
    }

    run('deliveries', async () => {
      // Asked on every run of a Monday afternoon, not only on the digest's own
      // timer, so a digest that could not be queued at 14:00 is not a lost week.
      if (digestIsDue(now) && (await queueDigest(env, now))) console.log('weekly digest queued');
      return summary(await deliverDue(env, TIMER_BUDGET_MS));
    });
    // Once an hour is often enough to know within the hour.
    if (event.cron === DELIVERY_CRON && now.getUTCMinutes() < DELIVERY_EVERY_MINUTES) {
      run('delivery alarm', () => runDeliveryAlarm(env, now));
    }
  },
};

/** What a run did, or nothing when there was nothing to do. */
function summary(result: Awaited<ReturnType<typeof deliverDue>>) {
  const idle = Object.values(result).every(
    (counts) =>
      counts.fault === undefined && counts.sent + counts.retry + counts.dropped + counts.skipped === 0,
  );
  return idle ? undefined : result;
}

/** Everything with a promised end date, several times a day and one step at a time. */
async function cleanUp(env: Env): Promise<void> {
  const steps: [string, () => Promise<unknown>][] = [
    ['unconfirmed signups', () => prunePendingSubscribers(env.DB)],
    ['unconfirmed launch signups', () => prunePendingLaunch(env.DB)],
    ['management codes', () => pruneEmailManageCodes(env.DB)],
    ['rate limits', () => pruneRateLimits(env.DB)],
    ['delivery log', () => pruneDeliveryLog(env.DB)],
  ];
  for (const [label, step] of steps) await background(`cleanup of ${label}`, step);
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  }

  switch (`${method} ${path}`) {
    case 'GET /':
    case 'GET /health':
      return handleHealth(request, env);
    case 'GET /v1/config':
      return handleConfig(request, env);
    case 'GET /v1/mobile-turnstile':
      return mobileTurnstilePage();
    case 'POST /v1/push/subscribe':
      return handlePushSubscribe(request, env);
    case 'POST /v1/push/unsubscribe':
      return handlePushUnsubscribe(request, env);
    case 'POST /v1/push/renew':
      return handlePushRenew(request, env);
    case 'POST /v1/push/status':
      return handlePushStatus(request, env);
    case 'POST /v1/push/test':
      return handlePushTest(request, env);
    case 'POST /v1/email/subscribe':
      return handleEmailSubscribe(request, env, ctx);
    case 'POST /v1/email/manage/request':
      return handleEmailManageRequest(request, env, ctx);
    case 'POST /v1/email/manage/verify':
      return handleEmailManageVerify(request, env);
    case 'GET /v1/email/confirm':
      return handleEmailConfirmGet(request, env);
    case 'POST /v1/email/confirm':
      return handleEmailConfirmPost(request, env);
    case 'GET /v1/email/unsubscribe':
      return handleUnsubscribeGet(request, env);
    case 'POST /v1/email/unsubscribe':
      return handleUnsubscribePost(request, env);
    case 'POST /v1/launch/subscribe':
      return handleLaunchSubscribe();
    case 'GET /v1/launch/confirm':
      return handleLaunchConfirmGet(request, env);
    case 'POST /v1/launch/confirm':
      return handleLaunchConfirmPost(request, env);
    case 'GET /v1/launch/unsubscribe':
      return handleLaunchUnsubscribeGet(request, env);
    case 'POST /v1/launch/unsubscribe':
      return handleLaunchUnsubscribePost(request, env);
    case 'GET /v1/preferences':
      return handleGetPreferences(request, env);
    case 'POST /v1/preferences':
      return handleSetPreferences(request, env);
    case 'POST /v1/app-error':
      return handleAppError(request, env);
    case 'POST /v1/notify':
      return handleNotify(request, env, ctx);
    default:
      throw notFound();
  }
}

// ------------------------------------------------------------------ meta

/**
 * Whether alerts are getting out, not merely whether the Worker is running.
 *
 * Anything other than "ok" where "ok" is expected makes it unhealthy. The old
 * version looked for one particular word and answered 200 for a mismatched key
 * pair, the very failure it was written to catch.
 */
async function handleHealth(request: Request, env: Env): Promise<Response> {
  const keys = await pushKeysProblem(env);
  const checks: Record<string, unknown> = {
    push: 'not configured',
    vapidKeyPair: keys ?? 'ok',
    email: emailEnabled(env),
    emailTransport: env.EMAIL_TRANSPORT,
    tokenSecret: Boolean(env.TOKEN_SECRET),
    notifySecret: Boolean(env.NOTIFY_SECRET),
    turnstile: Boolean(env.TURNSTILE_SECRET_KEY),
    // False means the morning sync is back to GitHub's late schedule alone,
    // and that nobody is told when deliveries stop.
    syncWatch: Boolean(env.GITHUB_DISPATCH_TOKEN),
  };

  try {
    const queue = await queueHealth(env.DB);
    checks.database = 'ok';
    checks.emailQueue = queue.stuck.email ? 'stuck' : 'ok';
    checks.pushQueue = queue.stuck.push ? 'stuck' : 'ok';
    if (pushEnabled(env)) checks.push = await pushRecord(env.DB);
    checks.lastDelivered = await lastDeliveries(env.DB);
  } catch {
    checks.database = 'unreachable';
  }

  const healthy =
    checks.database === 'ok' &&
    checks.vapidKeyPair === 'ok' &&
    checks.emailQueue === 'ok' &&
    checks.pushQueue === 'ok' &&
    checks.push !== 'failing' &&
    Boolean(checks.email && checks.tokenSecret && checks.notifySecret);
  return json({ ok: healthy, checks }, request, env, healthy ? 200 : 503);
}

/** What the browser needs to know before it can offer either channel. */
async function handleConfig(request: Request, env: Env): Promise<Response> {
  return json(
    {
      pushEnabled: pushEnabled(env),
      emailEnabled: emailEnabled(env),
      vapidPublicKey: env.VAPID_PUBLIC_KEY ?? null,
      turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
      turnstileRequired: Boolean(env.TURNSTILE_SECRET_KEY),
    },
    request,
    env,
  );
}

// ------------------------------------------------------------------ push

async function guard(request: Request, env: Env, name: string, limit: number): Promise<string> {
  const ipHash = await hashClientIp(request, requireSecret(env, 'TOKEN_SECRET'));
  if (!(await withinRateLimit(env.DB, `${name}:${ipHash}`, limit, 3600))) throw tooManyRequests();
  return ipHash;
}

/** An error in the phone app's own code: counted, with nothing about who or what was typed. */
async function handleAppError(request: Request, env: Env): Promise<Response> {
  await guard(request, env, 'app-error-from', 20);
  await countAppError(env.DB, appErrorKey(await readJson<Record<string, unknown>>(request, 1024)));
  return noContent(request, env);
}

async function handlePushSubscribe(request: Request, env: Env): Promise<Response> {
  if (!pushEnabled(env)) throw new HttpError(503, 'Push alerts are not configured yet.');
  await guard(request, env, 'push-subscribe', 30);

  const body = await readJson<Record<string, unknown>>(request);
  const endpoint = requirePushEndpoint(body.endpoint);
  const keys = await requireSubscriptionKeys(body.keys);
  const scope = requireScope(body.scope);
  const modelIds = requireModelIds(body.models, scope);

  // Anybody can make up an address on a real push service, and a list full of
  // those would slow down everyone else's alerts. So a device counts once it has
  // taken a message, which also shows its owner that alerts work. A device that
  // is on the list and working is not asked again.
  const known = await findPushByEndpoint(env.DB, endpoint);
  const proven = known !== null && known.failure_count === 0;
  // What a device on the list chose is kept even if its push service is having a
  // bad moment. Whether it works is for the message to show.
  if (known && !proven) {
    await savePushChoices(env.DB, known.id, { ...keys, scope });
    await setFollows(env.DB, 'push', known.id, modelIds);
  }
  if (!proven) await sendWelcomePush(env, { endpoint, ...keys });

  const subscription = await upsertPushSubscription(env.DB, { endpoint, ...keys, scope });
  if (!proven) await recordPushSuccess(env.DB, subscription.id);
  await setFollows(env.DB, 'push', subscription.id, modelIds);

  return json({ ok: true, scope, models: modelIds }, request, env);
}

/**
 * A browser swapped the device's address for a new one. Move the subscription.
 *
 * Knowing the old address is the authority to do it, as it is for leaving: only
 * the browser and this service ever have it.
 */
async function handlePushRenew(request: Request, env: Env): Promise<Response> {
  await guard(request, env, 'push-renew', 30);
  const body = await readJson<Record<string, unknown>>(request);
  const oldEndpoint = requirePushEndpoint(body.oldEndpoint, { leaving: true });
  const endpoint = requirePushEndpoint(body.endpoint);
  const keys = await requireSubscriptionKeys(body.keys);
  // Not added when unknown: what this person chose is lost, and guessing
  // "everything" is how people ended up with alerts they never asked for. The
  // alerts panel offers to reconnect instead.
  if (!(await renewPushSubscription(env.DB, oldEndpoint, { endpoint, ...keys }))) throw notFound();
  return json({ ok: true }, request, env);
}

/** What this service has saved for one device, so the panel need not guess. */
async function handlePushStatus(request: Request, env: Env): Promise<Response> {
  await guard(request, env, 'push-status', 120);
  const body = await readJson<Record<string, unknown>>(request);
  const known = await findPushByEndpoint(env.DB, requirePushEndpoint(body.endpoint, { leaving: true }));
  // Such a device is no longer sent anything, so telling its owner "subscribed"
  // would be false.
  if (!known || known.failure_count >= MAX_PUSH_FAILURES) return json({ subscribed: false }, request, env);
  return json(
    { subscribed: true, scope: known.scope, models: await getFollows(env.DB, 'push', known.id) },
    request,
    env,
  );
}

async function handlePushUnsubscribe(request: Request, env: Env): Promise<Response> {
  const body = await readJson<Record<string, unknown>>(request);
  // No rate limit and no authentication: knowing an endpoint is the only thing
  // this proves, and the endpoint is the browser's own. The worst an attacker
  // with someone's endpoint can do is stop notifications they could equally
  // have caused by spamming the endpoint until it was pruned.
  await deletePushSubscription(env.DB, requirePushEndpoint(body.endpoint, { leaving: true }));
  return noContent(request, env);
}

/** Sends one notification to the caller's own endpoint, so "it works" is provable. */
async function handlePushTest(request: Request, env: Env): Promise<Response> {
  if (!pushEnabled(env)) throw new HttpError(503, 'Push alerts are not configured yet.');
  await guard(request, env, 'push-test', 10);

  const body = await readJson<Record<string, unknown>>(request);
  const endpoint = requirePushEndpoint(body.endpoint);
  const keys = await requireSubscriptionKeys(body.keys);
  await sendWelcomePush(env, { endpoint, ...keys });
  return json({ ok: true }, request, env);
}

/**
 * Google answers "no such subscription" for the first seconds of a new one's
 * life. Signing up through the site in a real Chrome met this nearly every time
 * and it lasted up to five seconds or so. Taken at its word, it turned away
 * people who had only just said yes.
 */
const TOO_NEW_WAITS_MS = [1000, 1000, 2000, 3000, 4000, 4000];

/** Show the device what an alert looks like. Throws unless its push service took the message. */
async function sendWelcomePush(env: Env, target: PushTarget): Promise<void> {
  const send = () =>
    sendPush(
      target,
      buildNotificationPayload({
        title: 'PromptSpend alerts are on',
        body: 'This is what a price change will look like.',
        url: siteUrl(env),
        tag: 'promptspend-test',
      }),
      {
        publicKey: env.VAPID_PUBLIC_KEY!,
        privateKey: env.VAPID_PRIVATE_KEY!,
        subject: env.VAPID_SUBJECT,
      },
    );
  let outcome = await send();
  for (const wait of TOO_NEW_WAITS_MS) {
    if (outcome.status !== 'gone') break;
    await new Promise((resume) => setTimeout(resume, wait));
    outcome = await send();
  }

  if (outcome.status === 'sent') return;
  if (outcome.status === 'gone') {
    await deletePushSubscription(env.DB, target.endpoint);
    throw badRequest('That subscription is no longer valid. Try turning alerts off and on again.');
  }
  throw new HttpError(502, 'The push service would not accept the message.', JSON.stringify(outcome));
}

// ----------------------------------------------------------------- email

const DAY_SECONDS = 24 * 60 * 60;

/** Emails one address can be sent by the sign-up form in a day. Works even if the human check is beaten. */
const MAX_SIGNUP_MAIL_PER_ADDRESS = 3;
/** Of those, how many one connection can cause: never all, or a stranger could shut the owner out. */
const MAX_PER_ADDRESS_FROM_ONE_CONNECTION = 2;
/** Emails one connection can cause in a day, so that nobody uses up everybody's (`SIGNUP_TOTAL`) alone. */
const MAX_SIGNUP_MAIL_PER_CONNECTION = 20;

async function handleEmailSubscribe(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!emailEnabled(env)) throw new HttpError(503, 'Email alerts are not configured yet.');
  const ipHash = await guard(request, env, 'email-subscribe', 10);

  const body = await readJson<Record<string, unknown>>(request);
  const turnstile = await verifyTurnstile(
    env,
    typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined,
    request.headers.get('CF-Connecting-IP'),
    body.client === 'mobile' ? 'mobile_email_alerts' : 'web_email_alerts',
  );
  if (!turnstile.ok) {
    throw badRequest(
      'We could not verify that you are human. Refresh the page and try again.',
      (turnstile.errorCodes ?? []).join(','),
    );
  }

  const email = requireEmail(body.email);
  const cadence = requireCadence(body.cadence);
  const scope = requireScope(body.scope);
  const modelIds = requireModelIds(body.models, scope);

  // Every limit treats every address alike, subscribed or not, so none says
  // which it is. The total is looked at first and added to last: a request that
  // causes no mail is held against nobody, and nobody is told about mail that
  // was never sent.
  const day = (bucket: string, limit: number) => withinRateLimit(env.DB, bucket, limit, DAY_SECONDS);
  const paused = () => new HttpError(503, 'Sign-ups are paused for today. Please try again tomorrow.');
  if (await usedUp(env.DB, SIGNUP_TOTAL.bucket, SIGNUP_TOTAL.limit, SIGNUP_TOTAL.windowSeconds))
    throw paused();
  if (await usedUp(env.DB, `signup-connection:${ipHash}`, MAX_SIGNUP_MAIL_PER_CONNECTION, DAY_SECONDS))
    throw tooManyRequests();

  const existing = await findEmailByAddress(env.DB, email);
  const choices = { email, cadence, scope, consentIpHash: ipHash, modelIds };
  const addressKey = await pseudonym(`address:${email.toLowerCase()}`, requireSecret(env, 'TOKEN_SECRET'));
  if (
    !(await day(`signup-address:${addressKey}:${ipHash}`, MAX_PER_ADDRESS_FROM_ONE_CONNECTION)) ||
    !(await day(`signup-address:${addressKey}`, MAX_SIGNUP_MAIL_PER_ADDRESS))
  ) {
    // The link already in their inbox confirms whatever was chosen last, so
    // whoever used up the emails has not kept them from signing up.
    if (existing?.status === 'pending') await upsertPendingEmail(env.DB, choices);
    throw new HttpError(
      429,
      'This address has already had its sign-up emails for today, so we did not send another. Use the link in the newest one (check the spam folder), or try again tomorrow.',
    );
  }
  if (!(await day(`signup-connection:${ipHash}`, MAX_SIGNUP_MAIL_PER_CONNECTION))) throw tooManyRequests();
  if (!(await day(SIGNUP_TOTAL.bucket, SIGNUP_TOTAL.limit))) throw paused();

  if (existing?.status !== 'active') {
    const subscriber = await upsertPendingEmail(env.DB, choices);
    await recordMail(env.DB, subscriber.id, 'confirm');
  } else if (body.client === 'mobile') {
    // A public subscribe form is not authority to rewrite an existing
    // subscriber's choices. The app has a place to type a code...
    ctx.waitUntil(sendEmailManagementCode(env, email, ipHash));
  } else {
    // ...and the website does not, so it gets a link to the same settings.
    await recordMail(env.DB, existing.id, 'manage');
  }

  // Sending starts after the reply, and is tried again if it fails. The reply is
  // the same whether or not this address was already subscribed, and no longer
  // depends on the mail service, so it cannot be used to test whether someone
  // has an account here.
  ctx.waitUntil(background('sign-up mail', () => deliverDue(env, AFTER_REPLY_BUDGET_MS)));
  return json({ ok: true, pending: true }, request, env);
}

async function handleEmailManageRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (!emailEnabled(env)) throw new HttpError(503, 'Email alerts are not configured yet.');
  const ipHash = await guard(request, env, 'email-manage-request', 6);

  const body = await readJson<Record<string, unknown>>(request);
  const turnstile = await verifyTurnstile(
    env,
    typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined,
    request.headers.get('CF-Connecting-IP'),
    'mobile_email_alerts',
  );
  if (!turnstile.ok) {
    throw badRequest(
      'We could not verify that you are human. Refresh the check and try again.',
      (turnstile.errorCodes ?? []).join(','),
    );
  }

  const email = requireEmail(body.email);
  ctx.waitUntil(sendEmailManagementCode(env, email, ipHash));

  // Lookup, rate-limit, code creation and email delivery continue after this
  // deliberately uniform response. Keeping those operations off the response
  // path prevents delivery latency from becoming a subscriber-enumeration
  // signal.
  return json({ ok: true, pending: true }, request, env);
}

async function sendEmailManagementCode(env: Env, email: string, ipHash: string): Promise<void> {
  try {
    const subscriber = await findEmailByAddress(env.DB, email);

    if (subscriber?.status === 'active') {
      // One connection never gets all of an hour's codes, so a stranger cannot
      // use them up for the person they belong to.
      const bucket = `email-manage-subscriber:${subscriber.id}`;
      const withinSubscriberLimit =
        (await withinRateLimit(env.DB, `${bucket}:${ipHash}`, 2, 3600)) &&
        (await withinRateLimit(env.DB, bucket, 3, 3600));
      if (withinSubscriberLimit) {
        const code = createManageCode();
        const codeHash = await hashManageCode(requireSecret(env, 'TOKEN_SECRET'), subscriber.id, code);
        await storeEmailManageCode(env.DB, subscriber.id, codeHash);
        const message = renderManageCode(code, siteUrl(env));
        const result = await createTransport(env).send({
          to: subscriber.email,
          subject: message.subject,
          html: message.html,
          text: message.text,
        });
        if (!result.ok) {
          const stored = await latestEmailManageCode(env.DB, subscriber.id);
          if (stored) await deleteEmailManageCode(env.DB, stored.id);
          console.warn('manage-code delivery failed');
        }
      }
    }
  } catch {
    // The public response is intentionally already complete. Log no address or
    // exception object: either could contain subscriber data or provider detail.
    console.warn('manage-code dispatch failed');
  }
}

async function handleEmailManageVerify(request: Request, env: Env): Promise<Response> {
  if (!emailEnabled(env)) throw new HttpError(503, 'Email alerts are not configured yet.');
  await guard(request, env, 'email-manage-verify', 20);
  const body = await readJson<Record<string, unknown>>(request);
  const email = requireEmail(body.email);
  const code = parseManageCode(body.code);
  if (!code) throw badRequest('That code is invalid or expired. Request a new one.');

  const subscriber = await findEmailByAddress(env.DB, email);
  // Always do the same database lookup and HMAC work, including for an unknown
  // address, so response time does not reveal whether a person subscribes.
  const subjectId = subscriber?.id ?? '00000000-0000-0000-0000-000000000000';
  // The guess is counted before it is compared, so guesses sent at the same
  // moment cannot slip through together.
  const stored = await spendManageCodeGuess(env.DB, subjectId);
  const candidateHash = await hashManageCode(requireSecret(env, 'TOKEN_SECRET'), subjectId, code);
  if (subscriber?.status !== 'active' || !stored || !manageCodeMatches(stored.code_hash, candidateHash)) {
    if (stored && stored.attempts >= MAX_CODE_GUESSES) await deleteEmailManageCode(env.DB, stored.id);
    throw badRequest('That code is invalid or expired. Request a new one.');
  }

  await deleteEmailManageCode(env.DB, stored.id);
  const token = await issueToken(requireSecret(env, 'TOKEN_SECRET'), 'mobile-preferences', subscriber.id);
  return json(
    {
      ok: true,
      token,
      preferences: {
        email: subscriber.email,
        status: subscriber.status,
        cadence: subscriber.cadence,
        scope: subscriber.scope,
        models: await getFollows(env.DB, 'email', subscriber.id),
      },
    },
    request,
    env,
  );
}

/** The token of a page's own form, or of a mail client's one-click request. */
async function postedToken(request: Request): Promise<string> {
  const inAddress = new URL(request.url).searchParams.get('t');
  if (inAddress) return inAddress;
  const posted = (await request.formData().catch(() => null))?.get('t');
  return typeof posted === 'string' ? posted : '';
}

const confirmLinkProblem = (reason: string, again: string): Response =>
  expiredLinkPage(
    reason === 'expired'
      ? `Confirmation links are valid for 48 hours. ${again} and we will send a fresh one.`
      : 'That confirmation link could not be verified.',
  );

/** Asks. Only the button on the page confirms: see `confirmSubscriptionPage`. */
async function handleEmailConfirmGet(request: Request, env: Env): Promise<Response> {
  const token = new URL(request.url).searchParams.get('t') ?? '';
  const result = await verifyToken(tokenSecrets(env), 'confirm', token);
  if (!result.ok) return confirmLinkProblem(result.reason, 'Subscribe again');
  return confirmSubscriptionPage(token);
}

async function handleEmailConfirmPost(request: Request, env: Env): Promise<Response> {
  const result = await verifyToken(tokenSecrets(env), 'confirm', await postedToken(request));
  if (!result.ok) return confirmLinkProblem(result.reason, 'Subscribe again');

  await activateEmail(env.DB, result.subjectId);
  const subscriber = await findEmailById(env.DB, result.subjectId);
  if (!subscriber) return expiredLinkPage('That subscription no longer exists.');

  const manageUrl = await preferencesLink(env, result.subjectId);

  return page({
    title: 'Subscribed',
    heading: "You're on the list",
    body: `<p>PromptSpend will email this address ${
      subscriber.cadence === 'weekly' ? 'once a week' : 'as soon as prices move'
    }.</p>
      <p class="muted">Every message carries a one-click unsubscribe. Nothing is tracked: no opens, no clicks.</p>
      <a class="btn" href="${manageUrl}">Manage what you get</a>`,
  });
}

async function handleUnsubscribeGet(request: Request, env: Env): Promise<Response> {
  const token = new URL(request.url).searchParams.get('t') ?? '';
  const result = await verifyToken(tokenSecrets(env), 'unsubscribe', token);
  if (!result.ok) return expiredLinkPage('That unsubscribe link could not be verified.');
  return confirmUnsubscribePage(token);
}

async function handleUnsubscribePost(request: Request, env: Env): Promise<Response> {
  // Two shapes arrive here: our own form (urlencoded body) and RFC 8058
  // one-click from a mail client, which sends `List-Unsubscribe=One-Click` as
  // the body and puts the token in the query string.
  const result = await verifyToken(tokenSecrets(env), 'unsubscribe', await postedToken(request));
  if (!result.ok) return expiredLinkPage('That unsubscribe link could not be verified.');

  await unsubscribeEmail(env.DB, result.subjectId);
  return unsubscribedPage(siteUrl(env));
}

// --------------------------------------------------- mobile launch notify

/**
 * "Tell me when the apps are out" — closed.
 *
 * This was a single-message list, kept apart from price alerts at every layer:
 * its own table, its own token purposes, its own Turnstile action. The apps
 * shipped in September 2026, the website's form was replaced by the store
 * links, and the list was emptied, as the privacy policy promised. No
 * announcement was sent: the only confirmed address was the developer's own.
 *
 * The route answers 410 Gone, with the store links, rather than 404: anything
 * still posting here — an old tab, a cached page — should learn that the
 * thing it was waiting for has happened, not that it made a typo. Confirm and
 * unsubscribe stay: a confirmation link mailed before the close still resolves
 * to a page that makes sense, and leaving is always possible.
 */
async function handleLaunchSubscribe(): Promise<Response> {
  throw new HttpError(
    410,
    'The PromptSpend apps are out, so this list is closed. iPhone: https://apps.apple.com/app/id6800386428 · Android: https://play.google.com/store/apps/details?id=com.promptspend.app',
  );
}

async function handleLaunchConfirmGet(request: Request, env: Env): Promise<Response> {
  const token = new URL(request.url).searchParams.get('t') ?? '';
  const result = await verifyToken(tokenSecrets(env), 'launch-confirm', token);
  if (!result.ok) return confirmLinkProblem(result.reason, 'Sign up again');
  return confirmLaunchPage(token);
}

async function handleLaunchConfirmPost(request: Request, env: Env): Promise<Response> {
  const result = await verifyToken(tokenSecrets(env), 'launch-confirm', await postedToken(request));
  if (!result.ok) return confirmLinkProblem(result.reason, 'Sign up again');

  await activateLaunch(env.DB, result.subjectId);
  const subscriber = await findLaunchById(env.DB, result.subjectId);
  if (!subscriber) return expiredLinkPage('That signup no longer exists.');

  const unsubscribe = await issueToken(
    requireSecret(env, 'TOKEN_SECRET'),
    'launch-unsubscribe',
    result.subjectId,
  );
  const unsubscribeUrl = `${new URL(request.url).origin}/v1/launch/unsubscribe?t=${encodeURIComponent(unsubscribe)}`;

  return launchConfirmedPage(siteUrl(env), unsubscribeUrl);
}

async function handleLaunchUnsubscribeGet(request: Request, env: Env): Promise<Response> {
  const token = new URL(request.url).searchParams.get('t') ?? '';
  const result = await verifyToken(tokenSecrets(env), 'launch-unsubscribe', token);
  if (!result.ok) return expiredLinkPage('That unsubscribe link could not be verified.');
  return confirmLaunchUnsubscribePage(token);
}

async function handleLaunchUnsubscribePost(request: Request, env: Env): Promise<Response> {
  // Two shapes, same as the price-alert unsubscribe: our own form posts the
  // token in an urlencoded body, RFC 8058 one-click puts it in the query string.
  const result = await verifyToken(tokenSecrets(env), 'launch-unsubscribe', await postedToken(request));
  if (!result.ok) return expiredLinkPage('That unsubscribe link could not be verified.');

  await unsubscribeLaunch(env.DB, result.subjectId);
  return launchUnsubscribedPage(siteUrl(env));
}

// ----------------------------------------------------------- preferences

/** Whose settings the request may touch. */
async function subscriberFromLink(request: Request, env: Env): Promise<EmailSubscriber> {
  const url = new URL(request.url);
  const authorization = request.headers.get('Authorization') ?? '';
  const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  const token = bearer || url.searchParams.get('t') || '';
  const secrets = tokenSecrets(env);
  let result = await verifyToken(secrets, bearer ? 'mobile-preferences' : 'preferences', token);
  // A preference link from an alert email can be handed to the native app.
  // Once captured, the app removes it from navigation and carries it only in
  // the Authorization header. Keep those existing links interoperable.
  if (bearer && !result.ok) result = await verifyToken(secrets, 'preferences', token);
  if (!result.ok) throw unauthorized(`preferences token ${result.reason}`);
  const subscriber = await findEmailById(env.DB, result.subjectId);
  if (!subscriber) throw notFound();
  // Set to cancel every link one person was sent before that moment: see
  // docs/ALERTS.md. The column arrives with migration 0004; without it no link
  // is cancelled.
  if (subscriber.links_valid_from && result.issuedAt * 1000 < Date.parse(subscriber.links_valid_from)) {
    throw unauthorized('preferences link cancelled');
  }
  return subscriber;
}

async function handleGetPreferences(request: Request, env: Env): Promise<Response> {
  const subscriber = await subscriberFromLink(request, env);
  return json(
    {
      // The address is echoed so the UI can say *which* subscription is being
      // edited. The token already proves possession of it, so this discloses
      // nothing the holder did not have.
      email: subscriber.email,
      status: subscriber.status,
      cadence: subscriber.cadence,
      scope: subscriber.scope,
      models: await getFollows(env.DB, 'email', subscriber.id),
    },
    request,
    env,
  );
}

async function handleSetPreferences(request: Request, env: Env): Promise<Response> {
  const subscriber = await subscriberFromLink(request, env);
  const { id } = subscriber;
  const body = await readJson<Record<string, unknown>>(request);
  if (subscriber.status !== 'active') throw notFound();

  if (body.unsubscribe === true) {
    await unsubscribeEmail(env.DB, id);
    return json({ ok: true, status: 'unsubscribed' }, request, env);
  }

  const cadence = requireCadence(body.cadence);
  const scope = requireScope(body.scope);
  const modelIds = requireModelIds(body.models, scope);

  await updateEmailPreferences(env.DB, id, { cadence, modelIds, scope });
  return json({ ok: true, cadence, scope, models: modelIds }, request, env);
}

// ---------------------------------------------------------------- notify

async function handleNotify(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 256 * 1024) throw badRequest('Notify payload is too large.');

  const check = await verifySignature(
    requireSecret(env, 'NOTIFY_SECRET'),
    request.headers.get('X-PromptSpend-Timestamp'),
    request.headers.get('X-PromptSpend-Signature'),
    raw,
  );
  if (!check.ok) throw unauthorized(`notify signature ${check.reason}`);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw badRequest('Notify payload is not valid JSON.');
  }

  const problems = validateChangeSet(parsed);
  if (problems.length > 0) throw badRequest(`Notify payload is invalid: ${problems.join('; ')}`);
  const received = parsed as ChangeSet;
  const set = received.since
    ? withoutRepeats(received, await setsSince(env.DB, received.since, received.eventId))
    : received;

  const isNew =
    set.changes.length > 0 &&
    (await recordEvent(env.DB, set.eventId, JSON.stringify(set), changedModelIds(set)));

  // Reply first, then start delivering. A repeat of a known event starts the
  // same run: it queues nobody twice, and picks up whatever is still owed.
  // What does not fit in the time after a reply goes out on the timer.
  ctx.waitUntil(
    background('deliveries', async () => {
      console.log(`notify ${set.eventId}: ${JSON.stringify(await deliverDue(env, AFTER_REPLY_BUDGET_MS))}`);
    }),
  );

  return json(
    isNew
      ? { ok: true, eventId: set.eventId, models: changedModelIds(set).length }
      : { ok: true, duplicate: true, eventId: set.eventId },
    request,
    env,
  );
}

async function background(label: string, job: () => Promise<unknown>): Promise<void> {
  try {
    await job();
  } catch {
    // No exception objects: provider responses and bindings can contain
    // subscriber data or operational secrets.
    console.error(`${label} failed`);
  }
}
