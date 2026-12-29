/**
 * Errors from the iPhone and Android apps.
 *
 * The app says that its own code failed: which app version, which platform,
 * which over-the-air update, which screen, what kind of error, and where in
 * the bundle. Every field is checked against a closed list or a strict shape,
 * so a message, a name or a pasted prompt cannot get in. Nothing about the
 * phone or the person is accepted, and the sender's address is used only,
 * scrambled, for the same hourly limit every other endpoint has.
 *
 * Reports are counted, never stored one by one, in the counter table the rate
 * limits use. A timer that runs four times a day moves the counts into one GitHub issue and
 * deletes them, so a problem on someone's phone is seen the same day.
 *
 * The lists match `apps/mobile/src/lib/errorReports.ts`.
 */

import type { Env } from './env';
import { badRequest } from './lib/http';
import { commentOnIssue, findOpenIssue, github } from './lib/github';

const PLATFORMS = ['ios', 'android'];
const KINDS = ['screen', 'crash'];
const SCREENS = ['home', 'estimate', 'compare', 'data', 'learn', 'receipt', 'images', 'video', 'app'];
const NAMES = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'other'];
const APP = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const UPDATE = /^(?:store|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const AT = /^(?:unknown|\d{1,7}:\d{1,9})$/;

const PREFIX = 'app-error|';
/** A flood of invented reports must not fill the table or the issue. */
export const MAX_DISTINCT = 100;
export const APP_ERROR_TITLE = 'App errors on phones';

/** The counter's key, or a refusal. Unknown extra fields are ignored, never kept. */
export function appErrorKey(body: Record<string, unknown>): string {
  const pick = (value: unknown, ok: (text: string) => boolean): string => {
    if (typeof value !== 'string' || !ok(value)) throw badRequest('That is not an app error report.');
    return value;
  };
  return (
    PREFIX +
    [
      pick(body.app, (text) => APP.test(text)),
      pick(body.platform, (text) => PLATFORMS.includes(text)),
      pick(body.update, (text) => UPDATE.test(text)),
      pick(body.kind, (text) => KINDS.includes(text)),
      pick(body.screen, (text) => SCREENS.includes(text)),
      pick(body.name, (text) => NAMES.includes(text)),
      pick(body.at, (text) => AT.test(text)),
    ].join('|')
  );
}

export async function countAppError(db: D1Database, key: string, now = Date.now()): Promise<void> {
  await db
    .prepare(
      `INSERT INTO rate_limits (bucket, count, window_start)
       SELECT ?1, 1, ?2
        WHERE EXISTS (SELECT 1 FROM rate_limits WHERE bucket = ?1)
           OR (SELECT COUNT(*) FROM rate_limits WHERE bucket LIKE 'app-error|%') < ?3
       ON CONFLICT(bucket) DO UPDATE SET count = rate_limits.count + 1`,
    )
    .bind(key, Math.floor(now / 1000), MAX_DISTINCT)
    .run();
}

/**
 * Put what has been counted since the last look into the issue, then forget
 * it. The counts go only after GitHub has taken them, so a failed call means
 * a later report rather than a lost one.
 */
export async function runAppErrorWatch(
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ reported: number; reason?: string }> {
  const { results } = await env.DB.prepare(
    `SELECT bucket, count FROM rate_limits WHERE bucket LIKE 'app-error|%' ORDER BY count DESC, bucket`,
  ).all<{ bucket: string; count: number }>();
  if (results.length === 0) return { reported: 0 };
  const token = env.GITHUB_DISPATCH_TOKEN;
  if (!token) return { reported: 0, reason: 'no token' };

  const rows = results.map(({ bucket, count }) => {
    const [app, platform, update, kind, screen, name, at] = bucket.slice(PREFIX.length).split('|');
    return `| ${count} | ${kind === 'crash' ? 'app closed' : 'error screen'} | ${screen} | ${name} | \`${at}\` | ${app} | ${platform} | \`${update}\` |`;
  });
  const body = [
    'The apps reported errors in their own code since the last check.',
    '',
    '| Times | What the person saw | Screen | Error | Line:column | App | Platform | Update |',
    '| --: | --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    '`store` means the code inside the store build. Any other value is an over-the-air update: look it up in the update history, and roll it back if the errors began with it (`docs/MOBILE_OTA_UPDATES.md`). The line and column belong to that update’s bundle, and its source map gives the file.',
    '',
    'These come only from people who share usage statistics, and only from errors in the app’s JavaScript. Close this issue once the cause is fixed; a new error opens a new one.',
  ].join('\n');

  const gh = github(env, token, fetchImpl);
  const existing = await findOpenIssue(gh, APP_ERROR_TITLE);
  if (existing) {
    await commentOnIssue(gh, existing.number, body);
  } else {
    await gh('/issues', { method: 'POST', body: JSON.stringify({ title: APP_ERROR_TITLE, body }) });
  }

  // A report that arrived while GitHub was answering keeps its count.
  await env.DB.batch(
    results.flatMap(({ bucket, count }) => [
      env.DB.prepare('UPDATE rate_limits SET count = count - ? WHERE bucket = ?').bind(count, bucket),
      env.DB.prepare('DELETE FROM rate_limits WHERE bucket = ? AND count <= 0').bind(bucket),
    ]),
  );
  return { reported: results.length };
}
