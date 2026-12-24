/**
 * What a developer actually types, versus what the catalog calls it.
 *
 * The catalog's ids are not uniformly the ids that appear in source code. Some
 * are exactly the vendor's own name — `gpt-5.6`, `claude-sonnet-5`, `o3`,
 * `amazon.nova-2-lite-v1-0` — and some carry the upstream feed's routing prefix:
 *
 *     catalog id                    what is written in code
 *     gemini-gemini-2.5-flash   →   gemini-2.5-flash
 *     deepseek-deepseek-v3.2    →   deepseek-v3.2
 *     xai-grok-4.5              →   grok-4.5
 *     zai-glm-5                 →   glm-5
 *     moonshot-kimi-k2.6        →   kimi-k2.6
 *
 * Scanning for catalog ids alone would therefore have found OpenAI and Anthropic
 * models and silently missed every other provider — the failure would have
 * looked like the extension working fine.
 *
 * The fix is a list of the feed's routing prefixes, which are stripped. Every
 * other first segment is the vendor's own id and is left alone, so a model
 * captured under a new product name (vendor-wide capture, since 2026-12-02)
 * is matched by its catalog id the day it arrives, with nobody adding a line.
 * The test in vendor-ids.test.ts guards the one failure that stays silent: a
 * capture rule that strips a routing prefix (`stripPrefix` in
 * data/models-allowlist.json) this list does not know, so its models would
 * be scanned for under a form nobody writes. That fails the build instead.
 *
 * The proper home for this is the catalog itself — a `vendorId` field written by
 * the sync pipeline. That is a schema change touching the pipeline, the
 * validators and every consumer, so it is deliberately not done here. See
 * docs/DEFERRED.md.
 */

/**
 * First segments that are the upstream feed's routing prefix and are not part of
 * the id anyone writes. Stripping one yields the vendor-facing id.
 */
export const ROUTE_PREFIXES: ReadonlySet<string> = new Set([
  'byteplus',
  'dashscope',
  'deepseek',
  'gemini',
  'inception',
  'meta',
  'minimax',
  'mistral',
  'moonshot',
  'primeintellect',
  'sakana',
  'stepfun',
  'subq',
  'tencent',
  'upstage',
  'writer',
  'xai',
  'zai',
]);

/** The part of an id before its first hyphen. `gpt-5.6` → `gpt`, `o3` → `o3`. */
export function firstSegment(id: string): string {
  const hyphen = id.indexOf('-');
  return hyphen === -1 ? id : id.slice(0, hyphen);
}

/**
 * Every literal string that should resolve to this catalog id: the id itself,
 * plus the route-prefix-stripped form where there is one.
 *
 * Both are returned, never just the stripped form — someone reading a LiteLLM
 * config or this project's own API output will have the prefixed id in front of
 * them, and it should light up too.
 */
export function writtenFormsOf(id: string): string[] {
  const prefix = firstSegment(id);
  if (!ROUTE_PREFIXES.has(prefix)) return [id];
  const stripped = id.slice(prefix.length + 1);
  // A prefix with nothing after it is not a prefix. Defensive: no current id
  // looks like this, and if one ever does, the id itself is still returned.
  return stripped.length > 0 ? [id, stripped] : [id];
}

/** Every distinct first segment present in a set of ids, for the coverage test. */
export function prefixesInCatalog(ids: readonly string[]): Set<string> {
  return new Set(ids.map(firstSegment));
}
