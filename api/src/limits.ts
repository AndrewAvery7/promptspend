/**
 * What one caller may ask of this Worker.
 *
 * The API stays keyless, so the only thing to count is the connection's
 * address. The limits are generous and published on the hub: they exist so one
 * runaway script cannot run up an open-ended bill, not to ration the data.
 *
 * Counting is Cloudflare's rate-limiting binding: approximate, per location,
 * and forgotten after a minute. Nothing about a caller is stored or logged here.
 */
import type { Env } from './env';

/** Requests a minute per address to `/v1/`. Must match `ratelimits` in wrangler.jsonc (a test compares them). */
export const API_PER_MINUTE = 120;
/**
 * Calls a minute per address to `/mcp`. Higher, because claude.ai and ChatGPT
 * call a connector from their own servers, so many people share one address.
 */
export const MCP_PER_MINUTE = 600;
/** Seconds the counters run for, and so the honest answer to "when can I retry". */
export const RETRY_AFTER_SECONDS = 60;

/** Largest body `/mcp` reads. A real call is under 2 KB. */
export const MAX_BODY_BYTES = 64 * 1024;
/** Most JSON-RPC messages in one `/mcp` batch. */
export const MAX_BATCH = 20;

/**
 * The part of an address that says whose connection it is.
 *
 * One IPv6 home or server is handed a whole /64, more addresses than anybody
 * could count, so a limit on single addresses would not limit it at all.
 */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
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
 * True while this caller is inside the limit.
 *
 * Fails open: a limiter that is missing or erroring must not take a public
 * price API down with it.
 */
export async function withinLimit(
  request: Request,
  limiter: Env['API_LIMITER'] | undefined,
  calls = 1,
): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!limiter || !ip) return true;
  const key = networkOf(ip);
  try {
    // One count per call, rather than the binding's `delta`: the local runtime
    // refuses that option, and a refusal here would mean no limit at all.
    const counted = await Promise.all(Array.from({ length: calls }, () => limiter.limit({ key })));
    return counted.every(({ success }) => success);
  } catch (cause) {
    console.warn('rate limiter unavailable', cause instanceof Error ? cause.message : String(cause));
    return true;
  }
}

/** The body as text, or null once it passes `max` bytes. Never holds more than `max` in memory. */
export async function readCapped(request: Request, max: number): Promise<string | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}
