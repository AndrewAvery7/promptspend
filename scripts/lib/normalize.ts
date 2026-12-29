/**
 * Turning third-party catalogs into our schema.
 *
 * Everything here is pure so the merge rules can be unit-tested against
 * fixtures without touching the network.
 */
import type { Model, TokenizerSpec } from '../../src/lib/pricing/types';

export interface RawRate {
  /** Canonical id in our catalog (slugified source key). */
  id: string;
  /** The key exactly as it appeared upstream, for traceability. */
  sourceKey: string;
  providerId: string;
  inputPerMillion: number;
  outputPerMillion: number;
  cachedInputPerMillion?: number;
  contextWindow?: number;
  /** The feed's input ceiling. Kept apart from `contextWindow` because for
   *  OpenAI it is not the total context; used only to replace limits a
   *  reviewer recorded as an estimate (`Override.limitsEstimated`). */
  maxInput?: number;
  maxOutput?: number;
  /** Set only for a row captured by a maker rule: the feed's own flags, which
   *  describe that one model better than a vendor-wide default can. */
  capabilities?: { reasoning: boolean; vision: boolean };
  /** True when no named family matched and a maker rule captured the row. */
  auto?: boolean;
}

export interface FamilyRule {
  id: string;
  providerId: string;
  /** Regexes (as strings) matched against the upstream key. */
  include: string[];
  exclude?: string[];
  tokenizer: TokenizerSpec;
  capabilities: { reasoning: boolean; vision: boolean };
  /** Strip this prefix when deriving a display name. */
  stripPrefix?: string;
  /** Set on the rule a maker returns: the row was captured by its vendor's
   *  label, not by a named family, so it arrives flagged for review. */
  auto?: boolean;
}

/**
 * One rule per vendor for the vendor's own label (`dashscope/qwen…`,
 * `amazon.…`), so a model sold under a new product name is captured the first
 * morning the feed carries it, without anyone writing a pattern for it first.
 * Named families still run first and keep their exact behavior; a maker rule
 * only ever adds a row they miss, and only one that appeared after the start
 * line (`startLine`), so the hundreds of old rows already in the feed stay a
 * decision made once rather than a flood.
 */
export interface MakerRule {
  providerId: string;
  include: string[];
  exclude?: string[];
  /** The named family whose tokenizer and capabilities this vendor's new models start from. */
  defaultsFrom: string;
  /** Prefixes to strip for a display name; the first one the key starts with wins. */
  stripPrefixes?: string[];
  /** OpenRouter's vendor slugs for this maker, for the early-warning check. */
  openrouter?: string[];
}

export interface Allowlist {
  providers: { id: string; name: string; country: string; pricingUrl?: string }[];
  families: FamilyRule[];
  /** Keys matching any of these are never captured, whatever the family says. */
  globalExclude: string[];
  /** Vendor-wide capture: see MakerRule. */
  makers?: MakerRule[];
  /** Row types no maker rule captures (fine-tunes, speed tiers, audio, …). */
  makerExclude?: string[];
  /**
   * Feed keys that existed when vendor-wide capture began and were decided
   * then. Loaded from data/feed-start-line.json; a maker rule never captures
   * one of these. Without it the maker rules are off, so a fixture allowlist
   * behaves exactly as before.
   */
  startLine?: ReadonlySet<string>;
  /** Patterns from data/coverage-ignore.json: deliberate exclusions, which maker rules respect too. */
  ignore?: string[];
  /**
   * Catalog ids to drop for good. Because the merge keeps every previously
   * published model (a missing upstream row marks it stale rather than
   * deleting it), retiring a model has to be a deliberate, reviewable edit —
   * and this list is where that decision is written down.
   */
  retired?: string[];
}

export function slugify(key: string): string {
  return key
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Title-case a model key into something a human would recognize. */
export function prettyName(key: string, stripPrefix?: string): string {
  let name = key;
  if (stripPrefix && name.startsWith(stripPrefix)) name = name.slice(stripPrefix.length);
  name = name.replace(/^[a-z0-9-]+\//, '');
  // Bedrock's API version (`nova-premier-v1:0`) is not part of the model's name.
  name = name.replace(/-v\d+(:\d+)?$/, '');
  name = name.replace(/[-_]/g, ' ');
  name = name.replace(/\b(gpt|glm|api)\b/gi, (m) => m.toUpperCase());
  return name
    .split(' ')
    .map((word) => {
      if (/^[A-Z0-9.]+$/.test(word)) return word;
      if (/^\d/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const compiled = new Map<string, RegExp>();
function re(pattern: string): RegExp {
  let regex = compiled.get(pattern);
  if (!regex) {
    regex = new RegExp(pattern);
    compiled.set(pattern, regex);
  }
  return regex;
}
const anyMatch = (patterns: readonly string[] | undefined, key: string): boolean =>
  patterns?.some((pattern) => re(pattern).test(key)) ?? false;

/** The named family that captures this key, or nothing. Maker rules are not consulted. */
export function matchNamedFamily(key: string, allowlist: Allowlist): FamilyRule | null {
  if (anyMatch(allowlist.globalExclude, key)) return null;
  for (const family of allowlist.families) {
    if (anyMatch(family.exclude, key)) continue;
    if (anyMatch(family.include, key)) return family;
  }
  return null;
}

/**
 * The vendor whose own label this key carries, if any, ignoring the start
 * line. Shared filters and deliberate exclusions apply; whether the row is new
 * is the caller's question (`matchMaker` answers it).
 */
export function makerOf(key: string, allowlist: Allowlist): MakerRule | null {
  if (!allowlist.makers || anyMatch(allowlist.globalExclude, key)) return null;
  if (anyMatch(allowlist.makerExclude, key) || anyMatch(allowlist.ignore, key)) return null;
  for (const maker of allowlist.makers) {
    if (anyMatch(maker.exclude, key)) continue;
    if (anyMatch(maker.include, key)) return maker;
  }
  return null;
}

/** A maker rule's capture, as a family the rest of the pipeline already understands. */
export function matchMaker(key: string, allowlist: Allowlist): FamilyRule | null {
  if (!allowlist.startLine || allowlist.startLine.has(key)) return null;
  const maker = makerOf(key, allowlist);
  if (!maker) return null;
  const base = allowlist.families.find((family) => family.id === maker.defaultsFrom);
  if (!base) return null;
  const stripPrefix = maker.stripPrefixes?.find((prefix) => key.startsWith(prefix));
  return {
    id: `${maker.providerId}-auto`,
    providerId: maker.providerId,
    include: maker.include,
    tokenizer: base.tokenizer,
    capabilities: base.capabilities,
    ...(stripPrefix ? { stripPrefix } : {}),
    auto: true,
  };
}

/** Named families first, then the vendor-wide rules. */
export function matchFamily(key: string, allowlist: Allowlist): FamilyRule | null {
  return matchNamedFamily(key, allowlist) ?? matchMaker(key, allowlist);
}

/** LiteLLM's community catalog: `{ "<key>": { input_cost_per_token, ... } }`. */
export function fromLiteLLM(catalog: Record<string, unknown>, allowlist: Allowlist): RawRate[] {
  const rates: RawRate[] = [];

  for (const [key, value] of Object.entries(catalog)) {
    if (typeof value !== 'object' || value === null) continue;
    const entry = value as Record<string, unknown>;
    // `responses` is LiteLLM's mode for models OpenAI serves only through the
    // Responses API (the GPT-5.x Pro tiers, o1-pro, the Codex models). They are
    // billed per input and output token like any chat model, so they belong in
    // a cost calculator; which of them are captured is still the families' call.
    // Realtime, audio, image and embedding modes are not token-priced chat and stay out.
    if (entry.mode !== 'chat' && entry.mode !== 'responses') continue;

    const family = matchFamily(key, allowlist);
    if (!family) continue;

    const input = entry.input_cost_per_token;
    const output = entry.output_cost_per_token;
    if (typeof input !== 'number' || typeof output !== 'number') continue;
    if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) continue;

    // A free row has no cost to compare. Named families decide that for
    // themselves; a maker rule never adds one.
    if (family.auto && input === 0 && output === 0) continue;

    const cached = entry.cache_read_input_token_cost;
    const flags =
      family.auto &&
      typeof entry.supports_reasoning === 'boolean' &&
      typeof entry.supports_vision === 'boolean'
        ? { reasoning: entry.supports_reasoning, vision: entry.supports_vision }
        : undefined;

    rates.push({
      id: slugify(key),
      sourceKey: key,
      providerId: family.providerId,
      inputPerMillion: round6(input * 1e6),
      outputPerMillion: round6(output * 1e6),
      ...(typeof cached === 'number' && cached > 0 ? { cachedInputPerMillion: round6(cached * 1e6) } : {}),
      // LiteLLM's maximum input is not the total context window. Preserve the
      // existing fallback for other vendors, but never overwrite a verified
      // OpenAI total with this input-only figure.
      ...(family.providerId !== 'openai' && typeof entry.max_input_tokens === 'number'
        ? { contextWindow: Math.round(entry.max_input_tokens) }
        : {}),
      ...(typeof entry.max_input_tokens === 'number' ? { maxInput: Math.round(entry.max_input_tokens) } : {}),
      ...(typeof entry.max_output_tokens === 'number'
        ? { maxOutput: Math.round(entry.max_output_tokens) }
        : {}),
      ...(flags ? { capabilities: flags } : {}),
      ...(family.auto ? { auto: true } : {}),
    });
  }

  return rates.sort((a, b) => a.id.localeCompare(b.id));
}

interface OpenRouterModel {
  id?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown; input_cache_read?: unknown };
  context_length?: unknown;
}

/** OpenRouter's `/api/v1/models`, used only as an independent cross-check. */
export function fromOpenRouter(payload: unknown): Map<string, RawRate> {
  const out = new Map<string, RawRate>();
  const data = (payload as { data?: unknown })?.data;
  if (!Array.isArray(data)) return out;

  for (const item of data as OpenRouterModel[]) {
    if (typeof item?.id !== 'string') continue;
    const prompt = Number(item.pricing?.prompt);
    const completion = Number(item.pricing?.completion);
    if (!Number.isFinite(prompt) || !Number.isFinite(completion)) continue;
    if (prompt <= 0 && completion <= 0) continue;

    const cached = Number(item.pricing?.input_cache_read ?? Number.NaN);
    const rate: RawRate = {
      id: slugify(item.id),
      sourceKey: item.id,
      providerId: item.id.split('/')[0] ?? 'unknown',
      inputPerMillion: round6(prompt * 1e6),
      outputPerMillion: round6(completion * 1e6),
      ...(Number.isFinite(cached) && cached > 0 ? { cachedInputPerMillion: round6(cached * 1e6) } : {}),
      ...(typeof item.context_length === 'number' ? { contextWindow: Math.round(item.context_length) } : {}),
    };
    out.set(comparisonKey(item.id), rate);
  }
  return out;
}

/**
 * A loose key for matching the same model across catalogs whose naming
 * conventions differ (`moonshot/kimi-k2.6` vs `moonshotai/kimi-k2.6`).
 * Only the leaf name survives, stripped to alphanumerics.
 */
export function comparisonKey(key: string): string {
  const leaf = key.includes('/') ? key.slice(key.lastIndexOf('/') + 1) : key;
  return leaf.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Fields a hand-verified override may set. Anything absent falls through. */
export interface Override {
  id: string;
  providerId?: string;
  displayName?: string;
  status?: Model['status'];
  /** Marks this id as a routing alias for another catalog entry. */
  aliasOf?: string;
  releaseDate?: string;
  contextWindow?: number;
  /** A vendor-documented input ceiling, separate from the total context. */
  maxInput?: number;
  limitsSource?: string;
  maxOutput?: number;
  /** The vendor publishes no limits for this model, so the ones given are a
   *  conservative estimate. Shown as an estimate, and replaced by the feed's
   *  figures the morning the feed carries them (flagged for a person). */
  limitsEstimated?: boolean;
  /** Plain-English note on where the limits came from. */
  limitsNote?: string;
  /** A specialized model's group (src/lib/pricing/specialty.ts). Set here to
   *  decide it by hand; otherwise an OpenAI id is tagged from its own name. */
  specialty?: string;
  /** The general model this one is a configuration of. */
  basedOn?: string;
  capabilityIndex?: number;
  capabilities?: { reasoning: boolean; vision: boolean };
  tokenizer?: TokenizerSpec;
  pricing?: Partial<Model['pricing']>;
  /** A price a person read on the vendor's page (say which in `$note`), for a
   *  row whose price comes from the feed. It settles a change the pipeline is
   *  holding, and a "confirm this new model" flag, for exactly these figures:
   *  if the feed moves again the row is checked again. */
  confirmedPrice?: { input: number; output: number; cachedInput?: number };
  /** When true, these prices come from the vendor's own page. */
  vendorVerified?: boolean;
  lastVerified?: string;
  /** The vendor page that was read. Required in spirit whenever
   *  `vendorVerified` is set — that is what makes the claim checkable. */
  verifiedUrl?: string;
  /** The name on that page the price was read from, when it is not this
   *  row's own: a dated build (`grok-4-0709`), a variant
   *  (`grok-4.20-0309-reasoning`), or a retired name the page says is billed
   *  at another model's rate. The daily check looks for this name. */
  verifiedAs?: string;
  /** Where on that page to read, when the page prints the same model more than
   *  once and only one of those figures is this catalog's. Alibaba's Model
   *  Studio page is the case that forced this: it renders a separate table per
   *  region, every one of them listing `qwen3.7-max`, and a reader with no
   *  steer picks whichever it meets first. One sentence, handed to the reader
   *  verbatim. It narrows where to look; it never says what to find. */
  verifyHint?: string;
  /** A promotion the vendor's page prints with NO end date ("until further
   *  notice", "50% off at launch"). It cannot be an `intro` block, which needs
   *  an `until`, and inventing one would be fabricated provenance, so the
   *  standard rate stays the price. Recording the promotional figures here
   *  lets the daily check confirm the page instead of flagging the promotion
   *  every morning; it flags again the day the promotion changes, ends, or
   *  gains an end date (then it becomes an `intro`). Never used in estimates. */
  openPromo?: { input: number; output: number; cachedInput?: number };
}
