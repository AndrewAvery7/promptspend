import { afterEach, expect, it, vi } from 'vitest';
import { b64urlToBytes, concat, utf8 } from '../lib/bytes';
import { importPrivateKey } from './encrypt';
import { sendPush } from './send';
import { generateVapidKeys } from './vapid';

// The example receiver from RFC 8291, section 5, private key included.
const RECEIVER = {
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
};
const RECEIVER_PRIVATE = 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94';

afterEach(() => vi.restoreAllMocks());

const hmac = async (key: Uint8Array, data: Uint8Array) => {
  const imported = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return new Uint8Array(await crypto.subtle.sign('HMAC', imported, data));
};

/** What the receiving browser does with a message. */
async function open(body: Uint8Array): Promise<string> {
  const salt = body.subarray(0, 16);
  const sender = body.subarray(21, 21 + body[20]!);
  const mine = b64urlToBytes(RECEIVER.p256dh);
  const secret = await crypto.subtle.deriveBits(
    {
      name: 'ECDH',
      public: await crypto.subtle.importKey('raw', sender, { name: 'ECDH', namedCurve: 'P-256' }, false, []),
    } as unknown as SubtleCryptoDeriveKeyAlgorithm,
    await importPrivateKey(b64urlToBytes(RECEIVER_PRIVATE), mine, 'ECDH'),
    256,
  );
  const one = Uint8Array.of(1);
  const shared = await hmac(b64urlToBytes(RECEIVER.auth), new Uint8Array(secret));
  const root = await hmac(salt, await hmac(shared, concat(utf8('WebPush: info\0'), mine, sender, one)));
  const key = (await hmac(root, concat(utf8('Content-Encoding: aes128gcm\0'), one))).subarray(0, 16);
  const iv = (await hmac(root, concat(utf8('Content-Encoding: nonce\0'), one))).subarray(0, 12);
  const opened = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    await crypto.subtle.importKey('raw', key, { name: 'AES-GCM' }, false, ['decrypt']),
    body.subarray(21 + sender.length),
  );
  // The last byte only marks the end of the message.
  return new TextDecoder().decode(opened).slice(0, -1);
}

it('sends what a browser can open, signed so that a push service accepts it', async () => {
  const keys = await generateVapidKeys();
  const calls: { url: string; init: RequestInit }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    calls.push({ url: String(url), init: init as RequestInit });
    return new Response(null, { status: 201 });
  });
  const endpoint = 'https://fcm.googleapis.com/fcm/send/abc:def';
  const outcome = await sendPush({ endpoint, ...RECEIVER }, '{"title":"Hello"}', {
    ...keys,
    subject: 'https://example.com',
  });

  expect(outcome).toEqual({ status: 'sent' });
  expect(calls[0]!.url).toBe(endpoint);
  const headers = new Headers(calls[0]!.init.headers);
  expect(headers.get('Content-Encoding')).toBe('aes128gcm');
  expect(Number(headers.get('TTL'))).toBeGreaterThan(0);
  expect(await open(calls[0]!.init.body as Uint8Array)).toBe('{"title":"Hello"}');

  const [, token, key] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(headers.get('Authorization')!)!;
  expect(key).toBe(keys.publicKey);
  const [head, claims, signature] = token!.split('.');
  const verifier = await crypto.subtle.importKey(
    'raw',
    b64urlToBytes(key!),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  expect(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifier,
      b64urlToBytes(signature!),
      utf8(`${head}.${claims}`),
    ),
  ).toBe(true);
  const said = JSON.parse(new TextDecoder().decode(b64urlToBytes(claims!))) as Record<string, unknown>;
  expect(said).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'https://example.com' });
  const hours = ((said.exp as number) - Date.now() / 1000) / 3600;
  expect(hours).toBeGreaterThan(1);
  expect(hours).toBeLessThan(24);
});
