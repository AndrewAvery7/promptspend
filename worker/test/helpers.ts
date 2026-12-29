import { env } from 'cloudflare:test';
import { activateEmail, setFollows, upsertPendingEmail, upsertPushSubscription } from '../src/db/queries';

export async function clearDatabase(): Promise<void> {
  for (const table of [
    'email_manage_codes',
    'email_subscribers',
    'launch_subscribers',
    'push_subscriptions',
    'follows',
    'events',
    'deliveries',
    'rate_limits',
  ]) {
    await env.DB.exec(`DELETE FROM ${table}`);
  }
}

export async function subscribe(
  email: string,
  scope: 'all' | 'followed',
  models: string[],
  cadence: 'instant' | 'weekly' = 'instant',
) {
  const subscriber = await upsertPendingEmail(env.DB, { email, cadence, scope, consentIpHash: 'hash' });
  await setFollows(env.DB, 'email', subscriber.id, models);
  await activateEmail(env.DB, subscriber.id);
  return subscriber;
}

/** A device with real keys, so what is sent to it can be encrypted. */
export async function subscribePush(name: string, scope: 'all' | 'followed', models: string[] = []) {
  const device = await upsertPushSubscription(env.DB, {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    // The RFC 8291 example receiver.
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    scope,
  });
  await setFollows(env.DB, 'push', device.id, models);
  return device;
}
