/**
 * `POST /mcp` — the same MCP server as `@promptspend/mcp`, hosted.
 *
 * The npm package needs a terminal and Node. This endpoint needs neither: a
 * Claude.ai or ChatGPT user pastes `https://promptspend.dev/mcp` as a custom
 * connector and is done. Same tools, same descriptions, same answers — the
 * manifest and the tool functions are imported from `mcp/src`, not copied, so
 * the two cannot drift apart any more than the API and the site can.
 *
 * Streamable HTTP, stateless, JSON responses only. Every tool is a read of one
 * public file, so there is nothing to stream and no session worth keeping:
 * no `Mcp-Session-Id` is issued, `GET` (the optional server-to-client stream)
 * is declined with 405 as the spec allows, and each POST stands alone.
 */
import { Catalog } from '../../src/lib/pricing/catalog';
import { INSTRUCTIONS, SERVER_INFO, TOOLS } from '../../mcp/src/schema';
import {
  estimateCost,
  findCheaper,
  getPrice,
  getPriceOn,
  shorten,
  type CheaperInput,
  type EstimateInput,
} from '../../mcp/src/tools';
import type { PriceHistory } from '../../src/lib/pricing/history';
import { readCatalog, readHistory, type CatalogRead } from './catalog';
import type { Env } from './env';
import { corsHeaders, ERROR_DOCS } from './http';
import { MAX_BATCH, MAX_BODY_BYTES, RETRY_AFTER_SECONDS, readCapped, withinLimit } from './limits';

/** Newest first. A client asking for one of these gets it back; anything else gets the newest. */
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

interface RpcRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

type RpcId = string | number | null;

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
/** In the range JSON-RPC leaves to servers. */
const RATE_LIMITED = -32029;

function headers(extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...corsHeaders(),
    // POST and DELETE on top of the read-only API's GET/HEAD; the MCP client
    // sends its protocol version as a header, which a browser must be allowed to.
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
    'Cache-Control': 'no-store',
    ...extra,
  };
}

function reply(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: headers({ 'Content-Type': 'application/json; charset=utf-8', ...extra }),
  });
}

function tooMany(): Response {
  return reply(
    rpcError(
      null,
      RATE_LIMITED,
      `Too many calls from this address. Try again in ${RETRY_AFTER_SECONDS} seconds.`,
    ),
    429,
    { 'Retry-After': String(RETRY_AFTER_SECONDS) },
  );
}

/**
 * The public files, read at most once per HTTP request however many calls it
 * carries. Unpacking the catalog is the expensive part of a call.
 */
class Sources {
  private catalog?: Promise<{ read: CatalogRead; catalog: Catalog }>;
  private history?: Promise<PriceHistory>;
  constructor(
    private readonly env: Env,
    private readonly ctx: ExecutionContext,
  ) {}
  readCatalog() {
    this.catalog ??= readCatalog(this.env, this.ctx).then((read) => ({
      read,
      catalog: new Catalog(read.catalog),
    }));
    return this.catalog;
  }
  readHistory() {
    this.history ??= readHistory(this.env, this.ctx);
    return this.history;
  }
}

function rpcError(id: RpcId, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/** Answer one tools/call. Tool failures are results with isError, not protocol errors — the spec's split. */
async function callTool(params: unknown, sources: Sources) {
  const { name, arguments: rawArgs } = (params ?? {}) as { name?: unknown; arguments?: unknown };
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;
  if (typeof name !== 'string' || !TOOLS.some((t) => t.name === name)) return null;

  let read: CatalogRead;
  let catalog: Catalog;
  try {
    ({ read, catalog } = await sources.readCatalog());
  } catch {
    return {
      content: [
        {
          type: 'text',
          text: 'promptspend: the pricing catalog could not be read right now. Try again shortly.',
        },
      ],
      isError: true,
    };
  }

  const generatedAt = read.catalog.generatedAt;
  let result: unknown;
  try {
    switch (name) {
      case 'get_price': {
        const modelName = typeof args.model_name === 'string' ? args.model_name : '';
        result =
          args.as_of === undefined
            ? getPrice(catalog, generatedAt, modelName)
            : getPriceOn(catalog, await sources.readHistory(), modelName, String(args.as_of));
        break;
      }
      case 'estimate_cost':
        result = estimateCost(catalog, generatedAt, args as unknown as EstimateInput);
        break;
      default:
        result = findCheaper(catalog, generatedAt, args as unknown as CheaperInput);
    }
  } catch (error) {
    return {
      content: [
        { type: 'text', text: `promptspend: ${error instanceof Error ? error.message : String(error)}` },
      ],
      isError: true,
    };
  }

  // Same rule as the npm server: a copy past its window is labeled, never passed off as current.
  const ageHours = (Date.now() - Date.parse(generatedAt)) / 3.6e6;
  if ((read.stale || ageHours > 48) && typeof result === 'object' && result !== null) {
    result = {
      ...result,
      catalog_status: {
        served_from: 'cached_or_delayed_copy',
        generated_at: generatedAt,
        warning:
          'The published catalog may be out of date. Say that the pricing sync may be delayed when relaying these rates.',
      },
    };
  }
  return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
}

/** One JSON-RPC message in, one response object out (or null for a notification). */
async function handle(message: RpcRequest, sources: Sources): Promise<object | null> {
  const isRequest = message.id !== undefined;
  const id: RpcId = typeof message.id === 'string' || typeof message.id === 'number' ? message.id : null;

  if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return isRequest ? rpcError(id, INVALID_REQUEST, 'Not a JSON-RPC 2.0 request.') : null;
  }
  // Notifications (no id) need no answer; `notifications/initialized` is the usual one.
  if (!isRequest) return null;

  switch (message.method) {
    case 'initialize': {
      const asked = (message.params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
      const protocolVersion =
        typeof asked === 'string' && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call': {
      const result = await callTool(message.params, sources);
      return result
        ? { jsonrpc: '2.0', id, result }
        : rpcError(id, INVALID_PARAMS, `Unknown tool. Available: ${TOOLS.map((t) => t.name).join(', ')}.`);
    }
    default:
      return rpcError(id, METHOD_NOT_FOUND, `Method not found: ${shorten(message.method)}`);
  }
}

export async function mcpResponse(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: headers() });
  if (method !== 'POST') {
    // GET would open a server-to-client stream; this server never initiates
    // anything, so it declines, which the spec permits. DELETE ends a session,
    // and there are none.
    return new Response(
      JSON.stringify({
        error: 'This MCP endpoint accepts POST only. Point an MCP client at this URL.',
        code: 'method_not_allowed',
        docs: ERROR_DOCS,
      }),
      {
        status: 405,
        headers: headers({ 'Content-Type': 'application/json; charset=utf-8', Allow: 'POST, OPTIONS' }),
      },
    );
  }

  // Counted before the body is read, so a flood of junk costs as little as it can.
  if (!(await withinLimit(request, env.MCP_LIMITER))) return tooMany();

  const raw = await readCapped(request, MAX_BODY_BYTES);
  if (raw === null) {
    return reply(
      rpcError(null, INVALID_REQUEST, `The request body is over the ${MAX_BODY_BYTES / 1024} KB limit.`),
      413,
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(rpcError(null, PARSE_ERROR, 'The request body is not valid JSON.'), 400);
  }

  const sources = new Sources(env, ctx);
  if (Array.isArray(body)) {
    if (body.length === 0) return reply(rpcError(null, INVALID_REQUEST, 'Empty batch.'), 400);
    if (body.length > MAX_BATCH) {
      return reply(
        rpcError(null, INVALID_REQUEST, `A batch may hold at most ${MAX_BATCH} calls. Split this one.`),
        400,
      );
    }
    // Each call in a batch counts, or a batch would be a way around the limit.
    if (body.length > 1 && !(await withinLimit(request, env.MCP_LIMITER, body.length - 1))) return tooMany();
    const answers = (await Promise.all(body.map((m) => handle((m ?? {}) as RpcRequest, sources)))).filter(
      (a): a is object => a !== null,
    );
    return answers.length ? reply(answers) : new Response(null, { status: 202, headers: headers() });
  }

  const answer = await handle((body ?? {}) as RpcRequest, sources);
  return answer ? reply(answer) : new Response(null, { status: 202, headers: headers() });
}
