/**
 * Response plumbing.
 *
 * `Access-Control-Allow-Origin: *` here, where the alerts API allowlists
 * origins. The difference is what is at stake: that API accepts an email
 * address, so a page anywhere on the web must not be able to submit one on a
 * visitor's behalf. This one is read-only, unauthenticated, and serves data
 * that is already public at a URL. Being callable from any page is not a
 * weakness of the design, it *is* the design — a browser-side cost calculator
 * somebody else builds should be able to use it.
 */
import { EMBED_CSS, EMBED_SCRIPT, embedPolicy } from '../../src/lib/embed/calculator';
import { DATA_LICENSE } from '../../src/lib/license';
import { HUB_CONNECT_ORIGINS, HUB_IMG_ORIGINS, HUB_SCRIPT_ORIGINS } from './tracking';

/**
 * Every error this API can answer with, by its fixed code.
 *
 * The sentence in `error` may be reworded; the code may not. A program should
 * branch on the code. The hub's errors table and the OpenAPI description are
 * both built from this list, so neither can miss one.
 */
export const ERROR_CODES = {
  invalid_parameter: { status: 400, meaning: 'A filter or date has a value that cannot mean anything.' },
  invalid_model_id: { status: 400, meaning: 'The model id is not valid URL encoding.' },
  unknown_endpoint: { status: 404, meaning: 'There is nothing at that address.' },
  model_not_found: { status: 404, meaning: 'No model has that id. List them at /v1/models.' },
  method_not_allowed: { status: 405, meaning: 'Everything except /mcp is read-only: use GET.' },
  rate_limited: { status: 429, meaning: 'Too many requests from one address. Wait for Retry-After seconds.' },
  internal_error: { status: 500, meaning: 'Something went wrong on our side.' },
  catalog_unavailable: { status: 503, meaning: 'The price catalog could not be read. Try again shortly.' },
  history_unavailable: { status: 503, meaning: 'The price history could not be read. Try again shortly.' },
} as const satisfies Record<string, { status: number; meaning: string }>;

export type ErrorCode = keyof typeof ERROR_CODES;

export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    /** For the log only. Never sent. */
    readonly detail?: string,
  ) {
    super(message);
    this.status = ERROR_CODES[code].status;
  }
}

/** Fixed, not the request's own origin: an error is read long after, and often from a log. */
export const ERROR_DOCS = 'https://promptspend.dev/#errors';

/** `error` stays first and stays a sentence: clients written before the codes existed read it. */
export function errorResponse(
  code: ErrorCode,
  message: string,
  extraHeaders: Record<string, string> = {},
): Response {
  const response = json({ error: message, code, docs: ERROR_DOCS }, { status: ERROR_CODES[code].status });
  // Never kept: a cached 404 or 429 would outlive its cause.
  response.headers.set('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(extraHeaders)) response.headers.set(name, value);
  return response;
}

export function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    // Callers reading freshness from headers rather than the body need these
    // to survive a cross-origin fetch.
    'Access-Control-Expose-Headers':
      'ETag, Link, Retry-After, X-PromptSpend-Generated-At, X-PromptSpend-Stale, X-PromptSpend-Warning',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
}

export interface Freshness {
  generatedAt: string;
  stale: boolean;
}

/** Says on every data answer what it may be used for. */
export const LICENSE_LINK = `<${DATA_LICENSE.url}>; rel="license"`;

/**
 * Gives a data answer an ETag made from its own bytes, and turns it into a 304
 * when the caller already has them.
 *
 * It used to be made from the address and the catalog's timestamp. A promotion
 * ends at midnight UTC without the catalog changing, so a caller asking
 * politely was told "nothing changed" on the morning the price went up. The
 * same happened after a deploy that changed the response. The body is the only
 * thing that knows.
 *
 * Weak, because a proxy may compress the bytes on the way.
 */
export async function withEtag(request: Request, response: Response): Promise<Response> {
  if (response.status !== 200) return response;
  const body = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
  const tag = [...digest.subarray(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const headers = new Headers(response.headers);
  headers.set('ETag', `W/"${tag}"`);

  const asked = request.headers.get('If-None-Match');
  // A list is allowed, and so is the strong form of the same tag.
  const known = asked?.split(',').some((value) => value.trim().replace(/^W\//, '') === `"${tag}"`);
  if (known) {
    headers.delete('Content-Type');
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { status: 200, headers });
}

interface JsonOptions {
  status?: number;
  freshness?: Freshness;
  /** Seconds a shared cache may serve this without revalidating. */
  maxAge?: number;
  /** Said in a header as well as the body, so a CSV or a HEAD request carries it too. */
  warnings?: string[];
}

/** Header values are Latin-1; a warning can quote whatever the caller typed. */
function headerSafe(value: string): string {
  return value.replace(/[^\x20-\x7e]/g, '?').slice(0, 500);
}

export function json(body: unknown, options: JsonOptions = {}): Response {
  const { status = 200, freshness, maxAge = 300, warnings } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': freshness?.stale
      ? 'public, max-age=0, must-revalidate'
      : `public, max-age=${maxAge}, stale-while-revalidate=3600`,
    ...corsHeaders(),
  };
  if (warnings?.length) headers['X-PromptSpend-Warning'] = headerSafe(warnings.join(' '));
  if (freshness) {
    headers['X-PromptSpend-Generated-At'] = freshness.generatedAt;
    // Only present when it is true. A header that says `false` on every
    // response trains readers to ignore it.
    if (freshness.stale) headers['X-PromptSpend-Stale'] = 'true';
  }
  return new Response(`${JSON.stringify(body, null, 2)}\n`, { status, headers });
}

export function text(body: string, contentType: string, options: JsonOptions = {}): Response {
  const { status = 200, freshness, maxAge = 300, warnings } = options;
  const headers: Record<string, string> = {
    'Content-Type': contentType,
    'Cache-Control': freshness?.stale
      ? 'public, max-age=0, must-revalidate'
      : `public, max-age=${maxAge}, stale-while-revalidate=3600`,
    ...corsHeaders(),
  };
  if (warnings?.length) headers['X-PromptSpend-Warning'] = headerSafe(warnings.join(' '));
  if (freshness) {
    headers['X-PromptSpend-Generated-At'] = freshness.generatedAt;
    if (freshness.stale) headers['X-PromptSpend-Stale'] = 'true';
  }
  return new Response(body, { status, headers });
}

/**
 * The developer hub, with a real policy header.
 *
 * A Worker can set response headers, which the GitHub Pages side of this
 * project cannot — so the policy goes in a header rather than a meta tag, and
 * picks up `frame-ancestors`, which meta tags are not permitted to set.
 */
export function html(body: string, { maxAge = 3600, tags = true } = {}): Response {
  // A page without the visit tags (the status page) gets a policy without them.
  const hosts = tags
    ? { img: HUB_IMG_ORIGINS, script: ["'self'", ...HUB_SCRIPT_ORIGINS], connect: HUB_CONNECT_ORIGINS }
    : { img: [], script: ["'none'"], connect: [] };
  return new Response(body, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': `public, max-age=${maxAge}`,
      // The page's only script is the same-origin tag loader `/t.js`
      // (owner decision 2026-11-29, src/tracking.ts); the policy names exactly
      // the hosts those tags load from and report to, and no inline script.
      'Content-Security-Policy': [
        "default-src 'none'",
        "style-src 'self'",
        `img-src ${["'self'", 'data:', ...hosts.img].join(' ')}`,
        `script-src ${hosts.script.join(' ')}`,
        `connect-src ${["'self'", ...hosts.connect].join(' ')}`,
        "base-uri 'self'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join('; '),
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(),
    },
  });
}

const sha256 = async (source: string): Promise<string> => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source)));
  return `sha256-${btoa(String.fromCharCode(...digest))}`;
};

/**
 * The one answer of ours another site may frame (`/embed/calculator`).
 *
 * Kept apart from `html()` so that loosening this can never loosen that. We send
 * no `X-Frame-Options`, which cannot say "anywhere". Cloudflare may still add
 * one, and browsers ignore it where `frame-ancestors` is set. No visit tag, and
 * `no-transform` so that nothing on the way adds a script of its own.
 */
export async function framedHtml(body: string, status = 200): Promise<Response> {
  const policy = embedPolicy(await sha256(EMBED_SCRIPT), await sha256(EMBED_CSS));
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': status === 200 ? 'public, max-age=300, no-transform' : 'no-store, no-transform',
      'Content-Security-Policy': policy,
      'Permissions-Policy':
        'camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(), clipboard-write=(), fullscreen=()',
      'Referrer-Policy': 'strict-origin',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });
}
