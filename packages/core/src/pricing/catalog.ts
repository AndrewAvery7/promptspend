import type { Model, PricingCatalog, Provider } from './types';
import { assertCatalog, validateCatalog } from './types';
import { effectivePricing } from './effective';
import { isSyncStatus, type SyncStatus } from './health';
import { isSpecialized, specialtyInfo } from './specialty';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whole calendar days between an ISO date and a moment, counted the way a
 * reader counts them.
 *
 * Subtracting timestamps is the obvious version and it is wrong: `2026-08-06`
 * parses as midnight *UTC*, so at 7pm on the 6th in Chicago the arithmetic
 * returns 24.5 hours and the chip says "CHECKED 6 AUG" on the very day it was
 * checked. Both sides are reduced to a local midnight instead, and rounded
 * rather than floored so the 23- and 25-hour days either side of a daylight
 * saving change do not shift the answer.
 *
 * A negative value is preserved so callers can avoid claiming that future
 * evidence is current when the device clock is wrong.
 */
function calendarDaysBetween(isoDate: string, now: Date): number {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return 0;
  const checked = new Date(year, month - 1, day).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((today - checked) / DAY_MS);
}

/**
 * `fresh`   — checked within a day. `aging` — two days, which the monitor
 * tolerates. `stale` — past the monitor's threshold, or the last run was
 * degraded. `unknown` — the health manifest did not load.
 */
export type FreshnessLevel = 'fresh' | 'aging' | 'stale' | 'unknown';

export interface Freshness {
  level: FreshnessLevel;
  /** ISO date of the last clean run, or null when that is not known. */
  checkedOn: string | null;
  ageDays: number | null;
}

/** A country the catalog carries, and how many purchasable models sit behind
 *  it. The code is ISO-3166 alpha-2, exactly as the provider records it. */
export interface CountryCount {
  code: string;
  count: number;
}

/** Index a catalog for the lookups the UI does on every render. */
export class Catalog {
  readonly generatedAt: Date;
  /** Every row, aliases and stale entries included — the table shows them all. */
  readonly models: Model[];
  /** The distinct things in the catalog: no routing aliases. Retired
   *  (`deprecated`) rows are included — they are records, and counts, pages
   *  and the full table still show them. */
  readonly primaryModels: Model[];
  /** What a person can choose: primary rows the vendor still serves. Every
   *  picker, default and suggestion draws from this list, never from
   *  `primaryModels`, so a retired model cannot be added to an estimate. */
  readonly selectableModels: Model[];
  readonly providers: Provider[];
  /** Health of the last sync run, when the manifest is available. */
  readonly health: SyncStatus | null;
  private readonly byId: Map<string, Model>;
  private readonly providerById: Map<string, Provider>;

  constructor(raw: PricingCatalog, health: SyncStatus | null = null) {
    this.generatedAt = new Date(raw.generatedAt);
    this.providers = raw.providers;
    this.health = health;
    this.providerById = new Map(raw.providers.map((p) => [p.id, p]));
    this.models = [...raw.models].sort(
      (a, b) =>
        this.providerName(a).localeCompare(this.providerName(b)) || a.pricing.output - b.pricing.output,
    );
    this.primaryModels = this.models.filter((m) => m.aliasOf === undefined);
    this.selectableModels = this.primaryModels.filter((m) => Catalog.isSelectable(m));
    this.byId = new Map(raw.models.map((m) => [m.id, m]));
  }

  /**
   * Whether a model may be offered for selection: a primary row whose vendor
   * still serves it. A `deprecated` row has been shut down by its vendor and is
   * kept only as a record, so it can be looked at but never picked.
   */
  static isSelectable(model: Model): boolean {
    return model.aliasOf === undefined && model.status !== 'deprecated';
  }

  get(id: string): Model | undefined {
    return this.byId.get(id);
  }

  getAll(ids: readonly string[]): Model[] {
    return ids.map((id) => this.byId.get(id)).filter((m): m is Model => m !== undefined);
  }

  provider(model: Model): Provider | undefined {
    return this.providerById.get(model.providerId);
  }

  providerName(model: Model): string {
    return this.providerById.get(model.providerId)?.name ?? model.providerId;
  }

  /** The general model a specialized configuration is based on, when the
   *  catalog lists it (`gpt-6-luna-healthcare` → `gpt-6-luna`). */
  twinOf(model: Model): Model | undefined {
    return model.basedOn ? this.byId.get(model.basedOn) : undefined;
  }

  /** Every id that routes to `model`, for the "also known as" line. */
  aliasesOf(id: string): Model[] {
    return this.models.filter((m) => m.aliasOf === id);
  }

  /**
   * The date the published rates last actually moved, or null while no move
   * has been recorded.
   *
   * Null is a real answer, not a missing one. This used to fall back to
   * `generatedAt`, which meant a catalog carrying no change history displayed
   * the build date — the header announced a price change every morning the
   * site was rebuilt, and it was never wrong-looking enough for anyone to
   * check. Between a date that is always today and an admission that nothing
   * has moved yet, only one of them tells the reader anything.
   */
  pricesLastChanged(): string | null {
    const dates = this.models
      .map((m) => m.provenance.lastChanged)
      .filter((d): d is string => typeof d === 'string');
    return dates.sort().at(-1) ?? null;
  }

  /**
   * How many primary rows were read against the vendor's own pricing page.
   *
   * Derived rather than written down. It is the number this project is really
   * selling, so it is exactly the number that must not be a stale literal
   * somebody forgot to raise after a verification pass.
   */
  vendorVerifiedCount(): number {
    return this.primaryModels.filter((model) => model.provenance.source === 'vendor').length;
  }

  /**
   * How many primary rows come from a public price feed rather than the
   * vendor's own page. The complement of `vendorVerifiedCount()` over primary
   * rows, shown beside it so the split is visible rather than implied.
   */
  feedSourcedCount(): number {
    return this.primaryModels.filter((model) => model.provenance.source !== 'vendor').length;
  }

  /**
   * How many primary rows currently carry a review flag: two sources disagree,
   * or a price could not be settled. Shown on the landing page on purpose. The
   * project's claim is that it says so when it is not sure, and a count that
   * is derived cannot quietly stay at a flattering number.
   */
  flaggedForReviewCount(): number {
    return this.primaryModels.filter((model) => model.provenance.needsReview === true).length;
  }

  /** The date the sources were last successfully checked, if we know it. */
  sourcesLastChecked(): string | null {
    return this.health?.succeededAt?.slice(0, 10) ?? null;
  }

  /**
   * Whether the pipeline is currently keeping its promise, as a state the UI
   * can color rather than a date the reader has to interpret.
   *
   * The thresholds match `.github/workflows/freshness.yml`, which raises an
   * issue when the published catalog is more than two days old. A quiet
   * weekend must not look like a fault, and a fault must not look quiet.
   *
   * `unknown` is deliberately its own state rather than falling back to
   * `fresh`. A status light that reads "fine" when its own evidence failed to
   * load is the exact failure the freshness monitor exists to catch.
   */
  freshness(now: Date = new Date()): Freshness {
    const checkedOn = this.sourcesLastChecked();
    if (!this.health || !checkedOn) return { level: 'unknown', checkedOn: null, ageDays: null };

    const ageDays = calendarDaysBetween(checkedOn, now);
    if (ageDays < 0) return { level: 'unknown', checkedOn, ageDays: null };
    if (this.health.outcome === 'degraded' || ageDays > 2) {
      return { level: 'stale', checkedOn, ageDays };
    }
    return { level: ageDays >= 2 ? 'aging' : 'fresh', checkedOn, ageDays };
  }

  /**
   * The countries actually represented in the catalog, biggest first.
   *
   * Derived rather than listed, for the same reason the hero's counts are: a
   * hand-written list of countries is correct until the morning a sync adds a
   * provider from a new one, and nothing would fail loudly when it stopped
   * being. Counting only primary models means the number beside each flag is
   * the number of rows the filter will actually leave behind — an alias is not
   * a separate thing you can buy, and counting it would overstate every total.
   *
   * Ordered by count so the reader scans the largest first, then by code so the
   * order is a function of the catalog alone and does not shuffle between two
   * countries that happen to tie.
   */
  countries(): CountryCount[] {
    const counts = new Map<string, number>();
    for (const model of this.primaryModels) {
      const code = this.providerById.get(model.providerId)?.country;
      if (!code) continue;
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  }

  /**
   * Whether a model's provider is based in one of `countries`.
   *
   * An empty list means "every country", not "no country". The filter is a
   * narrowing the reader opts into, so its resting state has to be the whole
   * catalog — the alternative is a picker that starts empty and looks broken.
   */
  inCountries(model: Model, countries: readonly string[]): boolean {
    if (countries.length === 0) return true;
    const code = this.providerById.get(model.providerId)?.country;
    return code !== undefined && countries.includes(code);
  }

  /** Models grouped by provider, in display order, for the picker. Aliases are
   *  left out (one purchasable model should appear once) and so are retired
   *  models, which cannot be bought at all.
   *
   *  `specialized: false` hides the specialized models (healthcare, legal, …)
   *  from the resting list, but a search still finds them: a person typing
   *  "healthcare" or a model's name is asking for it. */
  byProvider(
    filter = '',
    countries: readonly string[] = [],
    options: { specialized?: boolean } = {},
  ): { provider: Provider; models: Model[] }[] {
    const needle = filter.trim().toLowerCase();
    const showSpecialized = options.specialized ?? true;
    const groups = new Map<string, Model[]>();

    for (const model of this.selectableModels) {
      if (!this.inCountries(model, countries)) continue;
      if (!needle && !showSpecialized && isSpecialized(model)) continue;
      if (needle) {
        const group = specialtyInfo(model)?.label ?? '';
        const haystack =
          `${model.displayName} ${this.providerName(model)} ${model.id} ${group}`.toLowerCase();
        if (!haystack.includes(needle)) continue;
      }
      const list = groups.get(model.providerId) ?? [];
      list.push(model);
      groups.set(model.providerId, list);
    }

    return [...groups.entries()]
      .map(([providerId, models]) => ({
        provider: this.providerById.get(providerId) ?? {
          id: providerId,
          name: providerId,
          country: '??',
        },
        models,
      }))
      .sort((a, b) => a.provider.name.localeCompare(b.provider.name));
  }

  /** Blended $/1M used as the value map's X axis: input-weighted, since most
   *  production workloads read far more than they write. */
  static blendedRate(model: Model, asOf?: Date): number {
    const pricing = asOf ? effectivePricing(model.pricing, asOf) : model.pricing;
    return 0.75 * pricing.input + 0.25 * pricing.output;
  }

  /**
   * The headline "price spread": cheapest against priciest on the *same*
   * measure.
   *
   * This used to divide the priciest output rate by the cheapest input rate,
   * which produced a much bigger and entirely meaningless number — input and
   * output are different goods, and no one ever chooses between them. Using
   * the blended rate on both sides makes the multiple something a reader can
   * check: it is the ratio of two numbers in the table below it.
   *
   * Measured on the prices in force at `asOf`, the ones the table shows. Using
   * list prices named a model as cheapest while a promotion had another below it.
   */
  rateSpread(asOf: Date = new Date()): {
    multiple: number;
    cheapest: Model;
    priciest: Model;
    cheapestRate: number;
    priciestRate: number;
  } | null {
    const rateOf = (model: Model) => Catalog.blendedRate(model, asOf);
    // General-purpose models only: a specialized model (GPT-6 Cyber at $20/$100)
    // is not one of the choices this headline is comparing.
    const priced = this.selectableModels.filter(
      (m) => rateOf(m) > 0 && m.provenance.stale !== true && !isSpecialized(m),
    );
    if (priced.length < 2) return null;

    let cheapest = priced[0]!;
    let priciest = priced[0]!;
    for (const model of priced) {
      if (rateOf(model) < rateOf(cheapest)) cheapest = model;
      if (rateOf(model) > rateOf(priciest)) priciest = model;
    }
    const cheapestRate = rateOf(cheapest);
    const priciestRate = rateOf(priciest);
    return { multiple: priciestRate / cheapestRate, cheapest, priciest, cheapestRate, priciestRate };
  }
}

/** How long the price list may take before the page stops waiting for it. */
export const CATALOG_TIMEOUT_MS = 8_000;

/** How long a price list that has arrived waits for its status file. */
const HEALTH_GRACE_MS = 500;

/** The two files' requests, when the page has already made them. */
export interface CatalogRequests {
  pricing: Promise<Response>;
  health: Promise<Response>;
}

/**
 * Fetch and validate the published catalog, plus the sync health manifest.
 *
 * Both requests start together, because a second round trip in front of the
 * homepage's first paint is slow on a phone. Only the price list is waited for:
 * the manifest is supporting evidence, so one that is missing, malformed or
 * late means the app says less, not that nobody sees a price.
 */
export async function loadCatalog(
  url: string,
  healthUrl?: string,
  early?: CatalogRequests,
): Promise<Catalog> {
  const healthRequest = early?.health ?? (healthUrl ? fetch(healthUrl, { cache: 'no-cache' }) : null);
  const health = healthRequest ? readHealth(healthRequest) : Promise.resolve(null);
  const raw = await within(
    CATALOG_TIMEOUT_MS,
    readJson(early?.pricing ?? fetch(url, { cache: 'no-cache' })),
    'Pricing data took too long to arrive',
  );
  const catalog = usableCatalog(raw);
  return new Catalog(catalog, await within(HEALTH_GRACE_MS, health, 'late').catch(() => null));
}

async function readJson(request: Promise<Response>): Promise<unknown> {
  const response = await request;
  if (!response.ok) {
    throw new Error(`Could not load pricing data (HTTP ${response.status})`);
  }
  return response.json();
}

function within<T>(ms: number, work: Promise<T>, late: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(late)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/**
 * The catalog without any row that fails its checks.
 *
 * One damaged row used to cost every visitor the whole list. A few are left
 * out instead; past one in twenty the file itself is not to be trusted, and
 * the original complaint stands.
 */
export function usableCatalog(raw: unknown): PricingCatalog {
  if (validateCatalog(raw).length === 0) return raw as PricingCatalog;
  const file = raw as PricingCatalog;
  if (!Array.isArray(file?.models)) assertCatalog(raw);

  const sound = new Map<string, Model>();
  for (const model of file.models) {
    // On its own, and without its alias, whose target is another row.
    const alone = { ...file, models: [{ ...model, aliasOf: undefined }] };
    if (validateCatalog(alone).length === 0 && !sound.has(model.id)) sound.set(model.id, model);
  }
  const models = [...sound.values()].filter((m) => m.aliasOf === undefined || sound.has(m.aliasOf));
  if (models.length < file.models.length * 0.95) assertCatalog(raw);

  const usable: unknown = { ...file, models };
  assertCatalog(usable);
  console.warn(`PromptSpend left out ${file.models.length - models.length} damaged price row(s)`);
  return usable;
}

/** The sync health manifest, or null when it is missing or malformed. Never throws. */
async function readHealth(request: Promise<Response>): Promise<SyncStatus | null> {
  try {
    const response = await request;
    if (!response.ok) return null;
    const parsed: unknown = await response.json();
    return isSyncStatus(parsed) ? parsed : null;
  } catch {
    /* the manifest is supporting evidence, not a dependency */
    return null;
  }
}
