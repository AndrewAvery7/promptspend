import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../env';
import { createTransport } from './transport';

const env = {
  EMAIL_TRANSPORT: 'cloudflare',
  EMAIL_API_TOKEN: 'test-only-token',
  CLOUDFLARE_ACCOUNT_ID: 'acct',
  EMAIL_FROM: 'alerts@example.test',
  EMAIL_FROM_NAME: 'PromptSpend',
  EMAIL_REPLY_TO: '',
} as unknown as Env;

const message = { to: 'Reader@example.test', subject: 'A price moved', html: '<p>x</p>', text: 'x' };

function answer(status: number, body: unknown) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
}

afterEach(() => vi.restoreAllMocks());

describe('what a mail provider’s answer means', () => {
  it('is delivered when the provider accepts it', async () => {
    answer(200, { result: { id: 'm1', permanent_bounces: [] } });
    expect(await createTransport(env).send(message)).toEqual({ ok: true, id: 'm1' });
  });

  it('is a bounce when the address is listed as one, even though the answer says success', async () => {
    answer(200, { result: { permanent_bounces: ['reader@example.test'] } });
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'recipient' });
  });

  /** Cloudflare: "suppressed recipient … or suppressed sender". One answer cannot say which. */
  it('leaves open whether a suppressed address is theirs or ours', async () => {
    answer(400, { errors: [{ code: 10205 }] });
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'suppressed' });
  });

  it('is the address when an accepted request dropped it as suppressed', async () => {
    answer(200, { result: { suppressed_recipients: ['reader@example.test'] } });
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'recipient' });
  });

  it.each([401, 403, 404, 409])('is our own setup, never the reader, for HTTP %i', async (status) => {
    answer(status, { errors: [{ code: 10000 }] });
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'service' });
  });

  it.each([
    [429, 10004],
    [500, 10003],
    [503, 10100],
  ])('is worth many tries when HTTP %i with code %i says nothing was sent', async (status, code) => {
    answer(status, { errors: [{ code }] });
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'busy' });
  });

  it.each([500, 502, 503, 504])('is no answer at all when HTTP %i does not say', async (status) => {
    answer(status, 'upstream is unwell');
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'unanswered' });
  });

  it('may have been sent when the provider never answers', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('slow', 'TimeoutError'));
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'unanswered' });
  });

  it('gives up on a provider that hangs', async () => {
    const fetched = answer(200, { result: {} });
    await createTransport(env).send(message);
    expect((fetched.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it('never repeats the provider’s own words, which can hold the address', async () => {
    answer(422, { errors: [{ code: 10001, message: 'cannot send to Reader@example.test' }] });
    const result = await createTransport(env).send(message);
    expect(result).toEqual({ ok: false, reason: 'rejected', detail: 'HTTP 422 code 10001' });
  });
});
