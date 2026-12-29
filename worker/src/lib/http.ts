/**
 * HTTP plumbing: CORS, JSON responses, and errors that never leak internals.
 */

import { allowedOrigins, type Env } from '../env';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Detail for the log only — never sent to the client. */
    readonly detail?: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, detail?: string) => new HttpError(400, message, detail);
export const unauthorized = (detail?: string) => new HttpError(401, 'Not authorized.', detail);
export const notFound = () => new HttpError(404, 'Not found.');
export const tooManyRequests = () =>
  new HttpError(429, 'Too many requests from this address. Try again in a few minutes.');

/**
 * Echo the caller's origin only when it is on the allowlist.
 *
 * Returning `*` would be simpler and is what most examples do, but these
 * endpoints accept an email address, so an unrestricted policy would let any
 * page on the web submit one on a visitor's behalf.
 */
export function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  const permitted = allowedOrigins(env);
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
  if (origin && permitted.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

export function json(body: unknown, request: Request, env: Env, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request, env),
    },
  });
}

export function noContent(request: Request, env: Env): Response {
  return new Response(null, {
    status: 204,
    headers: { 'X-Content-Type-Options': 'nosniff', ...corsHeaders(request, env) },
  });
}

/**
 * Parse a JSON body with a hard size ceiling.
 *
 * Workers will happily buffer a large body before the handler sees it; the
 * limit is here so a subscribe endpoint cannot be used to burn CPU on parsing
 * megabytes of nothing.
 */
export async function readJson<T>(request: Request, maxBytes = 16 * 1024): Promise<T> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > maxBytes) throw badRequest('Request body is too large.');

  const text = await request.text();
  if (text.length > maxBytes) throw badRequest('Request body is too large.');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw badRequest('Request body is not valid JSON.');
  }
}

/**
 * The part of an address that says whose connection it is.
 *
 * One IPv6 home or server is handed a whole /64, more addresses than anybody
 * could count, so limits that count single addresses do not limit it at all.
 */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const [head, tail] = ip.toLowerCase().split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const last = tail ? tail.split(':') : [];
    while (groups.length + last.length < 8) groups.push('0');
    groups.push(...last);
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * A stable pseudonymous identifier for a caller or an address.
 *
 * Rate limiting needs to tell callers apart, and consent records need to show a
 * signup was not fabricated; neither needs the address itself. Hashing with
 * the token secret means the table cannot be turned back into a list of IPs
 * even by someone holding a copy of it.
 */
export async function pseudonym(value: string, secret: string): Promise<string> {
  const data = new TextEncoder().encode(`${secret}:${value}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest).subarray(0, 12)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function hashClientIp(request: Request, secret: string): Promise<string> {
  return pseudonym(networkOf(request.headers.get('CF-Connecting-IP') ?? 'unknown'), secret);
}
