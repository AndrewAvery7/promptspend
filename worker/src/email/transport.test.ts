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

  it('is the address when the provider has suppressed it after earlier bounces', async () => {
    answer(400, { errors: [{ code: 10205 }] });
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'recipient' });
  });

  it.each([401, 403, 404, 409])('is our own setup, never the reader, for HTTP %i', async (status) => {
    answer(status, { errors: [{ code: 10000 }] });
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'service' });
  });

  it.each([429, 500, 503])('is worth another try for HTTP %i', async (status) => {
    answer(status, 'upstream is unwell');
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'busy' });
  });

  it('is worth another try when the provider never answers', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('slow', 'TimeoutError'));
    expect(await createTransport(env).send(message)).toMatchObject({ ok: false, reason: 'busy' });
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
