/**
 * Telling the owner that alerts have stopped.
 *
 * Without this the only sign was a line in a log nobody opens, and the first
 * person to notice was a subscriber who stopped hearing from us. Once an hour
 * the Worker asks itself whether messages are getting out; if not, it files one
 * reusable GitHub issue, where every other failure warning goes, and closes it
 * when things are right again.
 *
 * The repository is public, so an issue says what is wrong and never how many
 * people are affected or who.
 *
 * It cannot report its own death. `.github/workflows/service-health.yml` asks
 * `/health` from outside for that.
 */

import { emailEnabled, pushEnabled, type Env } from './env';
import { pushRecord, queueHealth } from './db/outbox';
import { digestIdFor, digestIsDue } from './fanout';
import { eventsById, usedUp } from './db/queries';
import { assertKeyPairMatches } from './push/vapid';
import { closeIssue, commentOnIssue, findOpenIssue, github, type Fetch } from './lib/github';

export const DELIVERY_ALERT_TITLE = 'Price alerts are not being delivered';

/**
 * Emails the sign-up form may cause in a day, all addresses together. Far above
 * a good day, and low enough that a flood neither costs much nor ruins the
 * sending reputation real alerts depend on.
 */
export const SIGNUP_TOTAL = { bucket: 'signup-total', limit: 300, windowSeconds: 24 * 60 * 60 };

/** An open issue is added to once a day, not once an hour. */
const REPEAT_AFTER_MS = 24 * 60 * 60 * 1000;

/** Whether the push keys are set and belong together. */
export async function pushKeysProblem(env: Env): Promise<string | null> {
  if (!pushEnabled(env)) return 'not set';
  try {
    await assertKeyPairMatches(env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
    return null;
  } catch {
    return 'not a matching pair';
  }
}

/**
 * Ask Cloudflare whether the email key still works, without sending anything.
 *
 * Only a definite "no" counts. The two addresses serve the two kinds of token,
 * and each refuses the other's.
 */
async function emailKeyRefused(env: Env, fetchImpl: Fetch): Promise<boolean> {
  if (env.EMAIL_TRANSPORT !== 'cloudflare' || !env.EMAIL_API_TOKEN) return false;
  const base = 'https://api.cloudflare.com/client/v4';
  for (const path of ['/user/tokens/verify', `/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/tokens/verify`]) {
    try {
      const response = await fetchImpl(`${base}${path}`, {
        headers: { Authorization: `Bearer ${env.EMAIL_API_TOKEN}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status < 400 || response.status > 403) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/** Everything wrong right now, in sentences fit for a public page. */
export async function deliveryProblems(env: Env, now: Date, fetchImpl: Fetch = fetch): Promise<string[]> {
  const problems: string[] = [];

  if (!emailEnabled(env)) problems.push('Email sending is not configured (`EMAIL_API_TOKEN`).');
  else if (await emailKeyRefused(env, fetchImpl)) {
    problems.push('Cloudflare refuses the email key: it has expired or been revoked (`EMAIL_API_TOKEN`).');
  }
  const keys = await pushKeysProblem(env);
  if (keys) problems.push(`The push keys are ${keys} (\`VAPID_PUBLIC_KEY\`, \`VAPID_PRIVATE_KEY\`).`);

  const queue = await queueHealth(env.DB);
  for (const [kind, name] of [
    ['email', 'Emails'],
    ['push', 'Push notifications'],
  ] as const) {
    if (queue.stuck[kind]) problems.push(`${name} have been waiting to go out for more than an hour.`);
    if (queue.expired[kind]) problems.push(`${name} were given up on in the last three days.`);
  }

  if ((await pushRecord(env.DB)) === 'failing') {
    problems.push('The last push notification reached nobody.');
  }

  if (queue.unanswered) {
    problems.push(
      'The email provider did not answer about some alerts, twice. They may have arrived or not, and are not sent again.',
    );
  }

  if (await usedUp(env.DB, SIGNUP_TOTAL.bucket, SIGNUP_TOTAL.limit, SIGNUP_TOTAL.windowSeconds)) {
    problems.push(
      `Email sign-ups are paused until midnight UTC: ${SIGNUP_TOTAL.limit} arrived in one day, which looks like abuse. Existing subscribers are not affected.`,
    );
  }

  // An hour's grace past the start of the digest window.
  if (digestIsDue(new Date(now.getTime() - 60 * 60 * 1000))) {
    const [digest] = await eventsById(env.DB, [digestIdFor(now)]);
    if (!digest) problems.push("This Monday's digest was not started.");
  }
  return problems;
}

export type AlarmResult = 'ok' | 'opened' | 'updated' | 'already open' | 'closed' | 'no token';

export async function runDeliveryAlarm(env: Env, now: Date, fetchImpl: Fetch = fetch): Promise<AlarmResult> {
  const problems = await deliveryProblems(env, now, fetchImpl);
  if (!env.GITHUB_DISPATCH_TOKEN) {
    if (problems.length > 0)
      console.error(`alerts are failing and there is no way to say so: ${problems.join(' ')}`);
    return problems.length > 0 ? 'no token' : 'ok';
  }

  const gh = github(env, env.GITHUB_DISPATCH_TOKEN, fetchImpl);
  const existing = await findOpenIssue(gh, DELIVERY_ALERT_TITLE);

  if (problems.length === 0) {
    if (!existing) return 'ok';
    await closeIssue(gh, existing.number, 'Recovered: alerts are going out again.');
    return 'closed';
  }

  const body = [
    ...problems.map((problem) => `- **${problem}**`),
    '',
    `Found at ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC by the alerts Worker. An email the provider refused is retried for three days and a push notification for one. An email it never answered about is sent once more only, because it may have arrived. Nobody is removed from the list over a fault of ours.`,
    '',
    '### Where to look, in order',
    '',
    '1. **https://api.promptspend.dev/health** names the part that is failing.',
    '2. **The email key.** Cloudflare dashboard → My Profile → API Tokens. If it has expired, make a new one with *Email Sending: Edit*, then `cd worker; npx wrangler secret put EMAIL_API_TOKEN`.',
    '3. **The sending domain.** Cloudflare dashboard → Compute → Email Service → Email Sending: is `promptspend.com` still verified, is the account within its quota, and is our own sender address on the suppression list?',
    '4. **Push.** `npm run check:push` in the main folder sends a real one through a copy of this service on your own machine. If that works, the fault is in the live keys or the devices.',
    '5. **The log.** `cd worker; npx wrangler tail` shows each run and why it stopped.',
    '',
    'More in [docs/ALERTS.md](../blob/main/docs/ALERTS.md#diagnosing). This issue is reused, and closes itself when alerts are going out again.',
  ].join('\n');

  if (existing) {
    const updated = Date.parse(existing.updated_at ?? '');
    if (now.getTime() - updated < REPEAT_AFTER_MS) return 'already open';
    await commentOnIssue(gh, existing.number, body);
    return 'updated';
  }
  await gh('/issues', { method: 'POST', body: JSON.stringify({ title: DELIVERY_ALERT_TITLE, body }) });
  return 'opened';
}
