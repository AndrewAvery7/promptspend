import { describe, expect, it } from 'vitest';
import { bytesToB64url, utf8 } from './bytes';
import { issueToken, verifyToken } from './tokens';

const SECRET = 'a-secret-long-enough-to-be-plausible';

describe('signed link tokens', () => {
  it('round-trips a subject through issue and verify', async () => {
    const token = await issueToken(SECRET, 'unsubscribe', 'sub_123');
    await expect(verifyToken(SECRET, 'unsubscribe', token)).resolves.toEqual({
      ok: true,
      subjectId: 'sub_123',
      issuedAt: expect.any(Number),
    });
  });

  /**
   * The property that matters most. An unsubscribe link travels through mail
   * scanners, forwards and archives; if it also authorized preference changes,
   * every one of those copies would be a credential for someone's settings.
   */
  it('refuses a token issued for a different purpose', async () => {
    const token = await issueToken(SECRET, 'unsubscribe', 'sub_123');
    await expect(verifyToken(SECRET, 'preferences', token)).resolves.toEqual({
      ok: false,
      reason: 'wrong-purpose',
    });
    await expect(verifyToken(SECRET, 'confirm', token)).resolves.toEqual({
      ok: false,
      reason: 'wrong-purpose',
    });
  });

  it('refuses a token signed with a different secret', async () => {
    const token = await issueToken('some-other-secret-entirely', 'confirm', 'sub_123');
    await expect(verifyToken(SECRET, 'confirm', token)).resolves.toEqual({
      ok: false,
      reason: 'bad-signature',
    });
  });

  it('refuses a token whose claims have been edited', async () => {
    const token = await issueToken(SECRET, 'preferences', 'sub_123');
    const [version, , signature] = token.split('.');
    const forged = btoa(JSON.stringify({ p: 'preferences', s: 'sub_victim', e: 4102444800 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    await expect(verifyToken(SECRET, 'preferences', `${version}.${forged}.${signature}`)).resolves.toEqual({
      ok: false,
      reason: 'bad-signature',
    });
  });

  it('expires a confirmation token after 48 hours', async () => {
    const issuedAt = Date.UTC(2026, 0, 1);
    const token = await issueToken(SECRET, 'confirm', 'sub_123', issuedAt);

    const justInside = issuedAt + 47 * 60 * 60 * 1000;
    await expect(verifyToken(SECRET, 'confirm', token, justInside)).resolves.toEqual({
      ok: true,
      subjectId: 'sub_123',
      issuedAt: issuedAt / 1000,
    });

    const justOutside = issuedAt + 49 * 60 * 60 * 1000;
    await expect(verifyToken(SECRET, 'confirm', token, justOutside)).resolves.toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('expires a mobile preferences token after 30 minutes', async () => {
    const issuedAt = Date.UTC(2026, 0, 1);
    const token = await issueToken(SECRET, 'mobile-preferences', 'sub_123', issuedAt);

    await expect(
      verifyToken(SECRET, 'mobile-preferences', token, issuedAt + 29 * 60 * 1000),
    ).resolves.toEqual({
      ok: true,
      subjectId: 'sub_123',
      issuedAt: issuedAt / 1000,
    });
    await expect(
      verifyToken(SECRET, 'mobile-preferences', token, issuedAt + 31 * 60 * 1000),
    ).resolves.toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  /**
   * Unsubscribe links have to keep working. Someone digging up a year-old
   * newsletter to get off the list must not be told the link has expired —
   * that is precisely the situation where a broken link becomes a complaint.
   */
  it('keeps unsubscribe tokens valid for a year', async () => {
    const issuedAt = Date.UTC(2026, 0, 1);
    const token = await issueToken(SECRET, 'unsubscribe', 'sub_123', issuedAt);
    const elevenMonths = issuedAt + 334 * 24 * 60 * 60 * 1000;
    await expect(verifyToken(SECRET, 'unsubscribe', token, elevenMonths)).resolves.toEqual({
      ok: true,
      subjectId: 'sub_123',
      issuedAt: issuedAt / 1000,
    });
  });

  /** It opens somebody's settings, and alerts get forwarded. Every alert carries a fresh one. */
  it('keeps preferences links for thirty days', async () => {
    const issuedAt = Date.UTC(2026, 0, 1);
    const day = 24 * 60 * 60 * 1000;
    const token = await issueToken(SECRET, 'preferences', 'sub_123', issuedAt);
    expect((await verifyToken(SECRET, 'preferences', token, issuedAt + 29 * day)).ok).toBe(true);
    expect((await verifyToken(SECRET, 'preferences', token, issuedAt + 31 * day)).ok).toBe(false);
  });

  it('accepts the previous secret while one is being replaced, and no other', async () => {
    const token = await issueToken(SECRET, 'unsubscribe', 'sub_123');
    const next = 'the-secret-that-took-its-place';
    expect((await verifyToken([next, SECRET], 'unsubscribe', token)).ok).toBe(true);
    expect((await verifyToken([next], 'unsubscribe', token)).ok).toBe(false);
  });

  it('still accepts a link sent before links said when they were issued', async () => {
    const issuedAt = Date.UTC(2026, 10, 1) / 1000;
    const claims = { p: 'preferences', s: 'sub_123', e: issuedAt + 365 * 24 * 60 * 60 };
    const body = `1.${bytesToB64url(utf8(JSON.stringify(claims)))}`;
    const key = await crypto.subtle.importKey('raw', utf8(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    const token = `${body}.${bytesToB64url(await crypto.subtle.sign('HMAC', key, utf8(body)))}`;
    await expect(verifyToken(SECRET, 'preferences', token, Date.UTC(2027, 5, 1))).resolves.toEqual({
      ok: true,
      subjectId: 'sub_123',
      issuedAt,
    });
  });

  it.each([
    ['empty', ''],
    ['not a token', 'hello'],
    ['wrong version', '2.abc.def'],
    ['missing signature', '1.abc'],
    ['extra segments', '1.a.b.c'],
  ])('rejects a malformed token (%s)', async (_label, token) => {
    const result = await verifyToken(SECRET, 'confirm', token);
    expect(result.ok).toBe(false);
  });
});
