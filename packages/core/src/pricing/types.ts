/**
 * Shape of `public/data/pricing.json` — the single artifact the daily sync
 * pipeline produces and the whole app consumes. Bump `SCHEMA_VERSION` (and the
 * loader's migration path) if any field changes meaning.
 *
 * v2 added: `pricing.cacheWrite`, `pricing.cacheStoragePerMillionTokenHour`, `pricing.longContext`, `Model.aliasOf`,
 * `provenance.verifiedUrl`, `provenance.lastChanged` and `provenance.stale`.
 */
export const SCHEMA_VERSION = 2;

/**
 * `current` and `legacy` are both still sold — legacy is an older generation the
 * vendor keeps serving. `deprecated` means the vendor has shut the model down:
 * the row stays in the catalog as a record of what it cost, but nothing offers
 * it for selection (see `Catalog.isSelectable`). It is the existing value rather
 * than a new `retired` one on purpose — installed app and extension builds
 * validate this enum, and a value they have never seen would fail the whole
 * catalog on their devices.
 */
export type ModelStatus = 'current' | 'legacy' | 'deprecated';

/** How a token count for this family is arrived at. */
export type TokenizerSpec =
  | { kind: 'tiktoken'; encoding: 'o200k_base' | 'cl100k_base' }
  | {
      kind: 'approx';
      /** Non-CJK text: the middle figure, used wherever the text itself is not read. */
      charsPerToken: number;
      /** Plain writing, where measured. Used with `codeCharsPerToken`, never alone. */
      proseCharsPerToken?: number;
      /** Source code and JSON, where measured. */
      codeCharsPerToken?: number;
      /** Chinese, and Japanese too unless `japaneseCharsPerToken` is given. */
      cjkCharsPerToken: number;
      /** CJK characters of a text that has kana in it, where that was measured. */
      japaneseCharsPerToken?: number;
      note?: string;
    };

/**
 * A published rate tier that replaces the base rates once a request's input
 * crosses `thresholdTokens`. OpenAI's GPT-5.x families bill the *entire*
 * request at 2× input / 1.5× output above 272K input tokens, so the engine
 * swaps rates wholesale rather than charging only the excess.
 */
export interface LongContextTier {
  /** Input tokens in one request above which this tier applies. */
  thresholdTokens: number;
  /** True where the vendor's tier starts *at* the threshold rather than above
   *  it: xAI bills a prompt of exactly 200,000 tokens at the higher rates,
   *  OpenAI and Google only one that is larger. Additive and optional. */
  thresholdInclusive?: boolean;
  input: number;
  output: number;
  cachedInput?: number;
  cacheWrite?: number;
}

export interface Pricing {
  /** USD per 1M input tokens. */
  input: number;
  /** USD per 1M output tokens. */
  output: number;
  /** USD per 1M input tokens served from the provider's prompt cache. */
  cachedInput?: number;
  /** USD per 1M tokens to *write* the cache. Both OpenAI and Anthropic charge
   *  1.25× base input; it is billed once per cached prefix, not per read. */
  cacheWrite?: number;
  /** USD per 1M tokens to write the cache with a one-hour lifetime, where the
   *  vendor sells one beside the default (Anthropic: 2× input against 1.25×
   *  for five minutes). `cacheWrite` stays the default, shorter lifetime, and
   *  estimates use it; this rate is published so the longer option is visible. */
  cacheWrite1h?: number;
  /** Separate cache-residency charge in USD per 1M cached tokens per hour.
   * The estimator cannot include it without a retention duration, so the
   * engine surfaces it as an explicit bill-exclusion warning. */
  cacheStoragePerMillionTokenHour?: number;
  /** Multiplier applied to both rates when the batch API is used (e.g. 0.5). */
  batchDiscount?: number;
  /** Multiplier for cached input in batch, where it is not `batchDiscount`:
   *  1 means batch leaves the cached rate alone. Also 1 where the vendor
   *  prints no batch price for cached input, so none is assumed. */
  batchCachedInputDiscount?: number;
  /** True only when the vendor's own page shows this model has no batch
   *  discount. A missing `batchDiscount` on its own means "not on file", and
   *  must never be published as "none"; see `./batch.ts`. */
  noBatchDiscount?: boolean;
  /** True only when the vendor's own price table shows this model with no
   *  cached-input price. It means the price is not published: not that cached
   *  input is free, and not that the model cannot cache. A missing
   *  `cachedInput` on its own means "not on file". */
  noCachedInputPrice?: boolean;
  /** Promotional pricing that expires — engine honors it up to `until`.
   *  Cache rates move with the promotion where the vendor publishes them. */
  intro?: {
    input: number;
    output: number;
    cachedInput?: number;
    cacheWrite?: number;
    cacheStoragePerMillionTokenHour?: number;
    /** Last day the promotional rates apply, YYYY-MM-DD: the whole UTC day. */
    until: string;
  };
  /** Rates that replace the base ones for requests above a token threshold. */
  longContext?: LongContextTier;
  /** A price change the vendor has announced for a day that has not come. The
   *  engine applies it from that day, so a twelve-month figure includes it;
   *  the first sync on or after the day folds it into the rates above. */
  scheduled?: ScheduledChange;
  /** When the rates above apply, for a vendor that bills by time of day
   *  ("Peak hours: 01:00–04:00 UTC"). Estimates use the rates above. */
  ratesApply?: string;
  /** Other published ways to buy the same tokens. Shown, never estimated. */
  rateOptions?: RateOption[];
}

/** The rates that change on `from`; the rest stay as they are. */
export interface ScheduledChange {
  /** First day the new rates apply, YYYY-MM-DD, from midnight UTC. */
  from: string;
  input?: number;
  output?: number;
  cachedInput?: number;
  cacheWrite?: number;
}

/**
 * Another published way to pay for a model. Kept as a multiple of its standard
 * rates, which is how vendors state it ("off-peak rates are half of the peak
 * rates"), so a price change moves the option with it.
 */
export interface RateOption {
  /** What the vendor calls it: "Off-peak", "12-hour cache write". */
  label: string;
  /** When it applies or what it takes to get it, as a sentence. */
  when: string;
  multiplier: number;
  /** Which standard rates it multiplies: every token rate, or the cache write. */
  applies: 'all' | 'cacheWrite';
}

export interface Provider {
  id: string;
  name: string;
  /** ISO-3166 alpha-2 of the operating company's home country. */
  country: string;
  pricingUrl?: string;
}

export interface Provenance {
  /** Which rung of the trust ladder this row came from. */
  source: 'vendor' | 'litellm' | 'openrouter';
  /** ISO date (YYYY-MM-DD) the price was last confirmed against its source. */
  lastVerified: string;
  /** ISO date (YYYY-MM-DD) the published rates last actually moved. */
  lastChanged?: string;
  /** The vendor page a human checked, for rows verified by hand. */
  verifiedUrl?: string;
  /** Set when automated sources disagreed and a human has not adjudicated yet. */
  needsReview?: boolean;
  reviewNote?: string;
  /** Stable identifiers for *why* review was raised, one per reason.
   *
   *  `reviewNote` is the human-facing rendering of the same reasons and embeds
   *  live figures — the disagreement percentage and both sides' rates — so it
   *  changes whenever a rate drifts by a rounding step. Keying "have we already
   *  raised this?" on that text made a standing disagreement look brand new
   *  every morning and opened a pull request per day. Codes do not move.
   *
   *  Written and read only by the sync pipeline, so this is additive: no app
   *  reader consumes it and `SCHEMA_VERSION` does not need to move. */
  reviewCodes?: string[];
  /** The price feed reports different rates, and no second source agrees yet.
   *  The row keeps the last confirmed price until one does; these are the
   *  reported figures and the day they were first seen. */
  pendingChange?: { input: number; output: number; cachedInput?: number; reportedOn: string };
  /** Set when upstream stopped listing the model but no retirement has been
   *  confirmed. The row is kept and marked rather than silently deleted. */
  stale?: boolean;
  /** Original status retained while a missing-upstream row is temporarily
   * demoted, so a recovered feed can restore the exact prior state. */
  statusBeforeStale?: ModelStatus;
}

export interface Model {
  id: string;
  providerId: string;
  displayName: string;
  status: ModelStatus;
  /** Set when this id is a routing alias for another catalog entry (e.g.
   *  `gpt-5.6` routes to `gpt-5.6-sol`). Aliases are hidden from pickers and
   *  charts so one purchasable model is not presented as two. */
  aliasOf?: string;
  releaseDate?: string;
  contextWindow: number;
  /** Maximum input per request, when separately documented. */
  maxInput?: number;
  maxOutput?: number;
  /** First-party documentation for context and input/output limits. */
  limitsSource?: string;
  pricing: Pricing;
  tokenizer: TokenizerSpec;
  capabilities: { reasoning: boolean; vision: boolean };
  /** Rough 0–100 capability estimate, used only for the value map's Y axis.
   *  Absent means "not scored" — the UI must not substitute a number. */
  capabilityIndex?: number;
  /** Set for a model the vendor sells for one field (healthcare, legal, life
   *  sciences, cybersecurity) rather than for general use; see
   *  `./specialty.ts`. Additive and optional: older app and extension builds
   *  ignore it, and app code must treat a value it does not know as a generic
   *  specialized model, never as an error. A plain string here on purpose. */
  specialty?: string;
  /** The general model this one is a configuration of, where that is true
   *  (`gpt-6-luna-healthcare` is based on `gpt-6-luna`). */
  basedOn?: string;
  /** Who can use a specialized model, in one plain sentence. */
  access?: string;
  /** True when the vendor publishes no limits for this model and the figures
   *  shown are a conservative estimate; `limitsNote` says so in words. */
  limitsEstimated?: boolean;
  /** Where the limits came from, when that is not simply `limitsSource`. */
  limitsNote?: string;
  provenance: Provenance;
}

export interface PricingCatalog {
  schemaVersion: number;
  generatedAt: string;
  providers: Provider[];
  models: Model[];
}

/** Narrow an unknown JSON blob to a catalog, throwing on anything malformed. */
export function assertCatalog(value: unknown): asserts value is PricingCatalog {
  const errors = validateCatalog(value);
  if (errors.length > 0) {
    throw new Error(`Invalid pricing catalog:\n- ${errors.join('\n- ')}`);
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[\w.:-]+$/;
const STATUSES: ModelStatus[] = ['current', 'legacy', 'deprecated'];
const SOURCES: Provenance['source'][] = ['vendor', 'litellm', 'openrouter'];
const ENCODINGS = ['o200k_base', 'cl100k_base'];

/**
 * Structural + sanity validation. Returns a list of human-readable problems so
 * the sync pipeline can print them all at once rather than failing on the first.
 *
 * Deliberately hand-written rather than schema-library-driven: the app ships
 * with no runtime dependency beyond React, and this is the one place where the
 * *sanity* rules — not just the shapes — are written down.
 */
export function validateCatalog(value: unknown): string[] {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null) return ['catalog is not an object'];
  const cat = value as Partial<PricingCatalog>;

  if (cat.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${SCHEMA_VERSION}, got ${String(cat.schemaVersion)}`);
  }
  if (typeof cat.generatedAt !== 'string' || Number.isNaN(Date.parse(cat.generatedAt))) {
    errors.push('generatedAt must be an ISO timestamp');
  }
  if (!Array.isArray(cat.providers) || cat.providers.length === 0) {
    errors.push('providers must be a non-empty array');
  }
  if (!Array.isArray(cat.models) || cat.models.length === 0) {
    errors.push('models must be a non-empty array');
    return errors;
  }

  const providerIds = new Set<string>();
  for (const provider of cat.providers ?? []) {
    const label = provider?.id ?? '(missing id)';
    if (typeof provider?.id !== 'string' || !SLUG.test(provider.id)) {
      errors.push(`provider ${label}: id must be a slug`);
    } else if (providerIds.has(provider.id)) {
      errors.push(`duplicate provider id: ${provider.id}`);
    } else {
      providerIds.add(provider.id);
    }
    if (typeof provider?.name !== 'string' || provider.name.length === 0) {
      errors.push(`provider ${label}: name is required`);
    }
    if (typeof provider?.country !== 'string' || !/^[A-Z]{2}$/.test(provider.country)) {
      errors.push(`provider ${label}: country must be an ISO-3166 alpha-2 code`);
    }
    if (provider?.pricingUrl !== undefined && !/^https:\/\//.test(provider.pricingUrl)) {
      errors.push(`provider ${label}: pricingUrl must be https`);
    }
  }

  const seen = new Set<string>();
  const ids = new Set<string>();
  for (const model of cat.models) {
    if (typeof model?.id === 'string' && model.id.length > 0) ids.add(model.id);
  }

  for (const model of cat.models) {
    const label = model?.id ?? '(missing id)';
    if (typeof model?.id !== 'string' || !SLUG.test(model.id)) {
      errors.push(`${label}: id must be a slug`);
    } else if (seen.has(model.id)) {
      errors.push(`duplicate model id: ${model.id}`);
    } else {
      seen.add(model.id);
    }
    if (!providerIds.has(model?.providerId as string)) {
      errors.push(`${label}: providerId "${model?.providerId}" is not in providers[]`);
    }
    if (typeof model?.displayName !== 'string' || model.displayName.length === 0) {
      errors.push(`${label}: displayName is required`);
    }
    if (!STATUSES.includes(model?.status as ModelStatus)) {
      errors.push(`${label}: status must be one of ${STATUSES.join(', ')}`);
    }
    if (model?.aliasOf !== undefined) {
      if (model.aliasOf === model.id) errors.push(`${label}: aliasOf points at itself`);
      else if (!ids.has(model.aliasOf)) {
        errors.push(`${label}: aliasOf "${model.aliasOf}" is not a known model`);
      }
    }
    if (model?.releaseDate !== undefined && !ISO_DATE.test(model.releaseDate)) {
      errors.push(`${label}: releaseDate must be YYYY-MM-DD`);
    }
    if (!Number.isInteger(model?.contextWindow) || (model?.contextWindow ?? 0) <= 0) {
      errors.push(`${label}: contextWindow must be a positive integer`);
    }
    if (model?.maxInput !== undefined) {
      if (!Number.isInteger(model.maxInput) || model.maxInput <= 0) {
        errors.push(`${label}: maxInput must be a positive integer`);
      } else if (Number.isInteger(model.contextWindow) && model.maxInput > model.contextWindow) {
        errors.push(`${label}: maxInput (${model.maxInput}) exceeds contextWindow`);
      }
    }
    if (model?.limitsSource !== undefined) {
      try {
        if (new URL(model.limitsSource).protocol !== 'https:') throw new Error('not HTTPS');
      } catch {
        errors.push(`${label}: limitsSource must be an HTTPS URL`);
      }
    }
    if (model?.maxOutput !== undefined) {
      if (!Number.isInteger(model.maxOutput) || model.maxOutput <= 0) {
        errors.push(`${label}: maxOutput must be a positive integer`);
      } else if (Number.isInteger(model.contextWindow) && model.maxOutput > model.contextWindow) {
        errors.push(`${label}: maxOutput (${model.maxOutput}) exceeds contextWindow`);
      }
    }
    if (model?.capabilityIndex !== undefined) {
      const ci: unknown = model.capabilityIndex;
      if (typeof ci !== 'number' || !Number.isFinite(ci) || ci < 0 || ci > 100) {
        errors.push(`${label}: capabilityIndex must be between 0 and 100`);
      }
    }
    for (const flag of ['reasoning', 'vision'] as const) {
      if (typeof model?.capabilities?.[flag] !== 'boolean') {
        errors.push(`${label}: capabilities.${flag} must be a boolean`);
      }
    }

    errors.push(...validateTokenizer(label, model?.tokenizer));
    errors.push(...validatePricing(label, model?.pricing));
    if (
      model?.pricing?.longContext !== undefined &&
      Number.isInteger(model.contextWindow) &&
      model.pricing.longContext.thresholdTokens >= model.contextWindow
    ) {
      errors.push(`${label}: longContext.thresholdTokens must be below contextWindow`);
    }
    if (
      model?.pricing?.intro !== undefined &&
      typeof cat.generatedAt === 'string' &&
      model.pricing.intro.until < cat.generatedAt.slice(0, 10)
    ) {
      errors.push(`${label}: pricing.intro expired before catalog.generatedAt`);
    }
    errors.push(...validateProvenance(label, model?.provenance));
  }
  return errors;
}

function validateTokenizer(label: string, spec: unknown): string[] {
  const errors: string[] = [];
  if (typeof spec !== 'object' || spec === null) return [`${label}: tokenizer spec is required`];
  const t = spec as {
    kind?: unknown;
    encoding?: unknown;
    charsPerToken?: unknown;
    cjkCharsPerToken?: unknown;
    japaneseCharsPerToken?: unknown;
    proseCharsPerToken?: unknown;
    codeCharsPerToken?: unknown;
  };

  if (t.kind === 'tiktoken') {
    if (typeof t.encoding !== 'string' || !ENCODINGS.includes(t.encoding)) {
      errors.push(`${label}: tokenizer.encoding must be one of ${ENCODINGS.join(', ')}`);
    }
  } else if (t.kind === 'approx') {
    const required: readonly string[] = ['charsPerToken', 'cjkCharsPerToken'];
    for (const key of [
      'charsPerToken',
      'cjkCharsPerToken',
      'japaneseCharsPerToken',
      'proseCharsPerToken',
      'codeCharsPerToken',
    ] as const) {
      const ratio = t[key];
      if (!required.includes(key) && ratio === undefined) continue;
      if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio <= 0 || ratio > 20) {
        errors.push(`${label}: tokenizer.${key} must be a plausible ratio (0–20)`);
      }
    }
    if ((t.proseCharsPerToken === undefined) !== (t.codeCharsPerToken === undefined)) {
      errors.push(`${label}: tokenizer.proseCharsPerToken and codeCharsPerToken come together or not at all`);
    }
  } else {
    errors.push(`${label}: tokenizer.kind must be "tiktoken" or "approx"`);
  }
  return errors;
}

function validateRate(label: string, field: string, rate: unknown, errors: string[]): rate is number {
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0) {
    errors.push(`${label}: ${field} must be a non-negative number`);
    return false;
  }
  return true;
}

function validatePricing(label: string, pricing: unknown): string[] {
  const errors: string[] = [];
  if (typeof pricing !== 'object' || pricing === null) return [`${label}: pricing block is missing`];
  const p = pricing as Partial<Pricing>;

  const input = validateRate(label, 'pricing.input', p.input, errors) ? p.input : undefined;
  const output = validateRate(label, 'pricing.output', p.output, errors) ? p.output : undefined;

  // A free tier is legitimate (some providers publish $0); only flag the
  // physically implausible case of output costing less than a tenth of input,
  // which in practice has always meant a parsing error upstream.
  if (input !== undefined && output !== undefined && output > 0 && input > 0 && output < input / 10) {
    errors.push(
      `${label}: output ($${output}) is implausibly low versus input ($${input}) — likely a source error`,
    );
  }
  if (input !== undefined && output !== undefined && input > 0 && output > 0 && input > output) {
    errors.push(
      `${label}: input ($${input}) exceeds output ($${output}) — likely an upstream input/output swap`,
    );
  }

  if (p.cachedInput !== undefined && validateRate(label, 'pricing.cachedInput', p.cachedInput, errors)) {
    if (input !== undefined && p.cachedInput > input) {
      errors.push(`${label}: cachedInput ($${p.cachedInput}) costs more than fresh input ($${input})`);
    }
  }
  if (p.cacheWrite !== undefined && validateRate(label, 'pricing.cacheWrite', p.cacheWrite, errors)) {
    if (input !== undefined && input > 0 && p.cacheWrite < input) {
      errors.push(
        `${label}: cacheWrite ($${p.cacheWrite}) is cheaper than input — every vendor charges more`,
      );
    }
  }
  if (p.cacheWrite1h !== undefined && validateRate(label, 'pricing.cacheWrite1h', p.cacheWrite1h, errors)) {
    if (p.cacheWrite !== undefined && p.cacheWrite1h < p.cacheWrite) {
      errors.push(
        `${label}: cacheWrite1h ($${p.cacheWrite1h}) is cheaper than the shorter cacheWrite ($${p.cacheWrite})`,
      );
    }
  }
  if (p.cacheStoragePerMillionTokenHour !== undefined) {
    validateRate(label, 'pricing.cacheStoragePerMillionTokenHour', p.cacheStoragePerMillionTokenHour, errors);
  }
  if (p.batchDiscount !== undefined) {
    if (typeof p.batchDiscount !== 'number' || !(p.batchDiscount > 0) || p.batchDiscount > 1) {
      errors.push(`${label}: batchDiscount must be a multiplier in (0, 1]`);
    }
  }
  if (p.batchCachedInputDiscount !== undefined) {
    const cached: unknown = p.batchCachedInputDiscount;
    if (typeof cached !== 'number' || !(cached > 0) || cached > 1) {
      errors.push(`${label}: batchCachedInputDiscount must be a multiplier in (0, 1]`);
    }
    if (p.batchDiscount === undefined) {
      errors.push(`${label}: batchCachedInputDiscount needs a batchDiscount beside it`);
    }
  }
  if (p.noBatchDiscount !== undefined) {
    if (typeof p.noBatchDiscount !== 'boolean') {
      errors.push(`${label}: noBatchDiscount must be a boolean`);
    } else if (p.noBatchDiscount && p.batchDiscount !== undefined) {
      errors.push(`${label}: noBatchDiscount contradicts batchDiscount`);
    }
  }
  if (p.noCachedInputPrice !== undefined) {
    if (typeof p.noCachedInputPrice !== 'boolean') {
      errors.push(`${label}: noCachedInputPrice must be a boolean`);
    } else if (p.noCachedInputPrice) {
      if (p.cachedInput !== undefined || p.intro?.cachedInput !== undefined) {
        errors.push(`${label}: noCachedInputPrice contradicts cachedInput`);
      }
      // With no cached rate the engine counts cached tokens at the input rate,
      // so a separate multiplier would charge them full price in a batch.
      if (p.batchCachedInputDiscount !== undefined) {
        errors.push(`${label}: noCachedInputPrice contradicts batchCachedInputDiscount`);
      }
    }
  }
  if (p.scheduled !== undefined) {
    const { from, ...rates } = p.scheduled;
    if (typeof from !== 'string' || !ISO_DATE.test(from)) {
      errors.push(`${label}: pricing.scheduled.from must be YYYY-MM-DD`);
    }
    if (Object.keys(rates).length === 0) errors.push(`${label}: pricing.scheduled changes no rate`);
    for (const [field, value] of Object.entries(rates)) {
      validateRate(label, `pricing.scheduled.${field}`, value, errors);
    }
  }
  if (p.ratesApply !== undefined && (typeof p.ratesApply !== 'string' || p.ratesApply.trim() === '')) {
    errors.push(`${label}: pricing.ratesApply must say when the rates apply`);
  }
  for (const option of p.rateOptions ?? []) {
    if (!option.label?.trim() || !option.when?.trim()) {
      errors.push(`${label}: every pricing.rateOptions entry needs a label and a when`);
    }
    if (!(Number.isFinite(option.multiplier) && option.multiplier > 0)) {
      errors.push(`${label}: pricing.rateOptions "${option.label}" needs a positive multiplier`);
    }
    if (option.applies !== 'all' && option.applies !== 'cacheWrite') {
      errors.push(`${label}: pricing.rateOptions "${option.label}" applies to an unknown rate`);
    } else if (option.applies === 'cacheWrite' && p.cacheWrite === undefined) {
      errors.push(
        `${label}: pricing.rateOptions "${option.label}" multiplies a cache-write rate that is not on file`,
      );
    }
  }
  if (p.intro !== undefined) {
    const introInput = validateRate(label, 'pricing.intro.input', p.intro.input, errors)
      ? p.intro.input
      : undefined;
    const introOutput = validateRate(label, 'pricing.intro.output', p.intro.output, errors)
      ? p.intro.output
      : undefined;
    if (
      p.intro.cachedInput !== undefined &&
      validateRate(label, 'pricing.intro.cachedInput', p.intro.cachedInput, errors) &&
      introInput !== undefined &&
      p.intro.cachedInput > introInput
    ) {
      errors.push(
        `${label}: pricing.intro.cachedInput ($${p.intro.cachedInput}) costs more than promotional input ($${introInput})`,
      );
    }
    if (
      p.intro.cacheWrite !== undefined &&
      validateRate(label, 'pricing.intro.cacheWrite', p.intro.cacheWrite, errors) &&
      introInput !== undefined &&
      introInput > 0 &&
      p.intro.cacheWrite < introInput
    ) {
      errors.push(
        `${label}: pricing.intro.cacheWrite ($${p.intro.cacheWrite}) is cheaper than promotional input`,
      );
    }
    if (p.intro.cacheStoragePerMillionTokenHour !== undefined) {
      validateRate(
        label,
        'pricing.intro.cacheStoragePerMillionTokenHour',
        p.intro.cacheStoragePerMillionTokenHour,
        errors,
      );
    }
    if (typeof p.intro.until !== 'string' || !ISO_DATE.test(p.intro.until)) {
      errors.push(`${label}: pricing.intro.until must be YYYY-MM-DD`);
    }
    if (introInput !== undefined && input !== undefined && introInput > input) {
      errors.push(`${label}: pricing.intro.input exceeds the standard input rate`);
    }
    if (introOutput !== undefined && output !== undefined && introOutput > output) {
      errors.push(`${label}: pricing.intro.output exceeds the standard output rate`);
    }
  }
  if (p.longContext !== undefined) {
    const lc = p.longContext;
    if (!Number.isInteger(lc.thresholdTokens) || lc.thresholdTokens <= 0) {
      errors.push(`${label}: longContext.thresholdTokens must be a positive integer`);
    }
    if (lc.thresholdInclusive !== undefined && typeof lc.thresholdInclusive !== 'boolean') {
      errors.push(`${label}: longContext.thresholdInclusive must be a boolean`);
    }
    const lcInput = validateRate(label, 'pricing.longContext.input', lc.input, errors);
    const lcOutput = validateRate(label, 'pricing.longContext.output', lc.output, errors);
    if (lc.cachedInput !== undefined) {
      validateRate(label, 'pricing.longContext.cachedInput', lc.cachedInput, errors);
    }
    if (lc.cacheWrite !== undefined) {
      validateRate(label, 'pricing.longContext.cacheWrite', lc.cacheWrite, errors);
    }
    if (input !== undefined && lcInput && lc.input < input) {
      errors.push(`${label}: longContext.input is cheaper than the base rate — tiers only ever cost more`);
    }
    if (output !== undefined && lcOutput && lc.output < output) {
      errors.push(`${label}: longContext.output is cheaper than the base rate — tiers only ever cost more`);
    }
  }
  return errors;
}

function validateProvenance(label: string, provenance: unknown): string[] {
  const errors: string[] = [];
  if (typeof provenance !== 'object' || provenance === null) {
    return [`${label}: provenance block is missing`];
  }
  const pr = provenance as Partial<Provenance>;

  if (!SOURCES.includes(pr.source as Provenance['source'])) {
    errors.push(`${label}: provenance.source must be one of ${SOURCES.join(', ')}`);
  }
  if (typeof pr.lastVerified !== 'string' || !ISO_DATE.test(pr.lastVerified)) {
    errors.push(`${label}: provenance.lastVerified must be YYYY-MM-DD`);
  }
  if (pr.lastChanged !== undefined && !ISO_DATE.test(pr.lastChanged)) {
    errors.push(`${label}: provenance.lastChanged must be YYYY-MM-DD`);
  }
  if (pr.verifiedUrl !== undefined && !/^https:\/\//.test(pr.verifiedUrl)) {
    errors.push(`${label}: provenance.verifiedUrl must be https`);
  }
  if (pr.source === 'vendor' && typeof pr.verifiedUrl !== 'string') {
    errors.push(`${label}: vendor provenance requires provenance.verifiedUrl`);
  }
  if (pr.needsReview !== undefined && typeof pr.needsReview !== 'boolean') {
    errors.push(`${label}: provenance.needsReview must be a boolean`);
  } else if (pr.needsReview === true && (typeof pr.reviewNote !== 'string' || pr.reviewNote.length === 0)) {
    errors.push(`${label}: needsReview is set but reviewNote is empty`);
  }
  if (
    pr.reviewCodes !== undefined &&
    (!Array.isArray(pr.reviewCodes) || pr.reviewCodes.some((code) => typeof code !== 'string'))
  ) {
    errors.push(`${label}: provenance.reviewCodes must be an array of strings`);
  }
  if (pr.pendingChange !== undefined) {
    const pending = pr.pendingChange as Partial<NonNullable<Provenance['pendingChange']>> | null;
    validateRate(label, 'provenance.pendingChange.input', pending?.input, errors);
    validateRate(label, 'provenance.pendingChange.output', pending?.output, errors);
    if (pending?.cachedInput !== undefined) {
      validateRate(label, 'provenance.pendingChange.cachedInput', pending.cachedInput, errors);
    }
    if (typeof pending?.reportedOn !== 'string' || !ISO_DATE.test(pending.reportedOn)) {
      errors.push(`${label}: provenance.pendingChange.reportedOn must be YYYY-MM-DD`);
    }
  }
  if (pr.stale !== undefined && typeof pr.stale !== 'boolean') {
    errors.push(`${label}: provenance.stale must be a boolean`);
  }
  if (pr.statusBeforeStale !== undefined && !STATUSES.includes(pr.statusBeforeStale)) {
    errors.push(`${label}: provenance.statusBeforeStale must be one of ${STATUSES.join(', ')}`);
  }
  return errors;
}
