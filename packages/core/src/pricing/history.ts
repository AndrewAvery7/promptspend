/**
 * The published price history, and what a model cost on a given day.
 *
 * `data/price-history.json` is written by the site build from a replay of every
 * committed version of the catalog (`scripts/lib/price-history.ts`), so it is
 * the same table as the citable CSV dataset. This module only reads it.
 *
 * "What did it cost on 15 August" has two honest answers and one dishonest
 * one. Honest: the rate PromptSpend published that day, or "we were not
 * tracking it yet". Dishonest: the nearest rate we have, quietly substituted
 * for a day we have no record of. A day before a model was listed therefore
 * returns `not_tracked`, never the first rate we saw.
 *
 * A `correction` row is a mistake in PromptSpend's record being put right (or,
 * once, being made), not the vendor repricing — so a figure published before a later correction may not be what
 * the vendor actually charged. Those corrections are returned alongside the
 * rate, so the caller can say so rather than present the old figure as fact.
 */
import { effectivePricing } from '../engine/cost';
import type { Pricing } from './types';

export type HistoryChange = 'listed' | 'delisted' | 'price' | 'correction' | 'coverage';

/** One row of the published history. Values are strings, as in the CSV: empty means not recorded. */
export interface HistoryRow {
  date: string;
  commit: string;
  model_id: string;
  model_name: string;
  provider_id: string;
  provider_name: string;
  change: HistoryChange;
  field: string;
  old_value: string;
  new_value: string;
  unit: string;
  source: string;
  source_url: string;
  provider_pricing_url: string;
}

export interface PriceHistory {
  schemaVersion: 1;
  /** UTC date of the first catalog. Nothing before it is on record. */
  firstDate: string;
  /** UTC date of the newest version the history was built from. */
  lastDate: string;
  rows: HistoryRow[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isPriceHistory(value: unknown): value is PriceHistory {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<PriceHistory>;
  return (
    v.schemaVersion === 1 &&
    typeof v.firstDate === 'string' &&
    DATE.test(v.firstDate) &&
    typeof v.lastDate === 'string' &&
    DATE.test(v.lastDate) &&
    Array.isArray(v.rows) &&
    v.rows.every(
      (r) =>
        typeof r === 'object' &&
        r !== null &&
        typeof r.date === 'string' &&
        typeof r.model_id === 'string' &&
        typeof r.change === 'string' &&
        typeof r.field === 'string' &&
        typeof r.new_value === 'string',
    )
  );
}

/** A calendar date that really exists, written YYYY-MM-DD. */
export function isCalendarDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export interface LaterChange {
  date: string;
  change: 'price' | 'correction' | 'delisted';
  field: string;
  from: string;
  to: string;
}

export type PriceOn =
  | { kind: 'before_history'; firstDate: string }
  | { kind: 'after_history'; lastDate: string }
  | { kind: 'not_tracked'; listedOn: string | null }
  | { kind: 'delisted'; delistedOn: string }
  | {
      kind: 'ok';
      /** The rates published that day, with any promotion then in force applied. */
      pricing: Pricing;
      /** The standard rates, before any promotion. */
      standard: Pricing;
      modelName: string;
      providerId: string;
      listedOn: string;
      source: string;
      sourceUrl: string;
      /** Rate moves after the date, oldest first. */
      later: LaterChange[];
      /** The rates in `pricing` that later corrections showed to be wrong. */
      misread: string[];
    };

function setPath(target: Record<string, unknown>, path: string, raw: string): void {
  const keys = path.split('.');
  let node = target;
  for (const key of keys.slice(0, -1)) {
    if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
    node = node[key] as Record<string, unknown>;
  }
  const last = keys[keys.length - 1]!;
  if (raw === '') delete node[last];
  else node[last] = path === 'intro.until' ? raw : Number(raw);
}

/** Drop a nested tier whose rates are no longer all recorded, so the engine never sees half of one. */
function tidy(pricing: Record<string, unknown>): Pricing {
  const intro = pricing.intro as Record<string, unknown> | undefined;
  if (intro && (typeof intro.input !== 'number' || typeof intro.output !== 'number' || !intro.until))
    delete pricing.intro;
  const tier = pricing.longContext as Record<string, unknown> | undefined;
  if (
    tier &&
    (typeof tier.thresholdTokens !== 'number' ||
      typeof tier.input !== 'number' ||
      typeof tier.output !== 'number')
  )
    delete pricing.longContext;
  return pricing as unknown as Pricing;
}

/**
 * Which of the rates in force on `date` later corrections prove wrong.
 *
 * Not simply every rate with a later correction: a mistake made and undone
 * after the date leaves two of them behind, and the figure before both was
 * right all along. So the corrections are applied to the rates of the day and
 * the result is compared. A vendor's own change ends the search for that rate,
 * because what follows it corrects a newer price.
 */
function misreadOn(standard: Pricing, rows: readonly HistoryRow[], date: string): string[] {
  const when = new Date(`${date}T12:00:00Z`);
  const later = rows.filter((r) => r.date > date);
  const correcting = new Set(later.filter((r) => r.change === 'correction').map((r) => r.commit));
  if (correcting.size === 0) return [];

  const state = structuredClone(standard) as unknown as Record<string, unknown>;
  const repriced = new Set<string>();
  const corrected = new Set<string>();
  for (const row of later) {
    if (row.change === 'price') repriced.add(row.field);
    if (repriced.has(row.field)) continue;
    // A promotion restored by a correction arrives as coverage rows in its commit.
    const promotion =
      row.change === 'coverage' && row.field.startsWith('intro.') && correcting.has(row.commit);
    if (row.change !== 'correction' && !promotion) continue;
    setPath(state, row.field, row.new_value);
    if (row.change === 'correction') corrected.add(row.field);
  }

  const fixed = tidy(state);
  const before = effectivePricing(standard, when) as unknown as Record<string, unknown>;
  const after = effectivePricing(fixed, when) as unknown as Record<string, unknown>;
  // The history does not record promotional cache rates, so while a promotion
  // is in force only its input and output rates can be judged.
  const promoted = after !== (fixed as unknown);
  return [...corrected].filter((field) => {
    if (promoted && field !== 'input' && field !== 'output') return false;
    return at(before, field) !== at(after, field);
  });
}

function at(value: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[key] : undefined,
      value,
    );
}

/**
 * The rates PromptSpend published for `modelId` at the end of UTC day `date`.
 * A row dated `date` counts: the daily sync publishes once a day, during the UTC day.
 */
export function priceOn(history: PriceHistory, modelId: string, date: string): PriceOn {
  if (date < history.firstDate) return { kind: 'before_history', firstDate: history.firstDate };
  if (date > history.lastDate) return { kind: 'after_history', lastDate: history.lastDate };

  const rows = history.rows.filter((r) => r.model_id === modelId);
  const listed = rows.find((r) => r.change === 'listed');
  let state: Record<string, unknown> | null = null;
  let current: HistoryRow | undefined;
  let delistedOn: string | null = null;
  let listedOn: string | null = null;

  for (const row of rows) {
    if (row.date > date) break;
    if (row.change === 'listed') {
      // A re-listing after a delisting starts the record afresh.
      if (state === null || delistedOn !== null) {
        state = {};
        delistedOn = null;
        listedOn = row.date;
      }
      setPath(state, row.field, row.new_value);
    } else if (row.change === 'delisted') {
      delistedOn = row.date;
    } else if (state !== null) {
      setPath(state, row.field, row.new_value);
    }
    current = row;
  }

  if (state === null || listedOn === null) return { kind: 'not_tracked', listedOn: listed?.date ?? null };
  if (delistedOn !== null) return { kind: 'delisted', delistedOn };

  const standard = tidy(state);
  const later: LaterChange[] = rows
    .filter(
      (r) => r.date > date && (r.change === 'price' || r.change === 'correction' || r.change === 'delisted'),
    )
    .map((r) => ({
      date: r.date,
      change: r.change as LaterChange['change'],
      field: r.field,
      from: r.old_value,
      to: r.new_value,
    }));

  return {
    kind: 'ok',
    pricing: effectivePricing(standard, new Date(`${date}T12:00:00Z`)),
    standard,
    modelName: current!.model_name,
    providerId: current!.provider_id,
    listedOn,
    source: current!.source,
    sourceUrl: current!.source_url,
    later,
    misread: misreadOn(standard, rows, date),
  };
}

// One model's record, shaped for a chart and a list of changes. A vendor
// repricing and a correction are kept apart; coverage rows never appear.

/** The two headline rates, the only ones drawn as lines. */
export type ChartRate = 'input' | 'output';

export interface StepPoint {
  date: string;
  value: number;
}

export interface RateChange {
  date: string;
  field: string;
  /** Empty means the rate had not been recorded. */
  from: string;
  to: string;
  unit: string;
  /** `price`: the vendor changed it. `correction`: PromptSpend's record was wrong. */
  kind: 'price' | 'correction';
}

export interface ModelHistory {
  /** The day PromptSpend first listed the model; null if it never did. */
  listedOn: string | null;
  /** Set when the model has since left the catalog. */
  delistedOn: string | null;
  /** Step series for the two headline rates, oldest first. */
  series: Record<ChartRate, StepPoint[]>;
  /** Every vendor repricing and correction, any rate, oldest first. */
  changes: RateChange[];
}

const CHART_RATES: readonly ChartRate[] = ['input', 'output'];

function numeric(raw: string): number | null {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function modelHistory(history: PriceHistory, modelId: string): ModelHistory {
  const series: Record<ChartRate, StepPoint[]> = { input: [], output: [] };
  const changes: RateChange[] = [];
  let listedOn: string | null = null;
  let delistedOn: string | null = null;

  // Rows are in commit order, which is date order.
  for (const row of history.rows) {
    if (row.model_id !== modelId) continue;

    if (row.change === 'listed') {
      // A re-listing after a delisting starts the record afresh.
      if (listedOn === null || delistedOn !== null) {
        listedOn = listedOn ?? row.date;
        delistedOn = null;
      }
    } else if (row.change === 'delisted') {
      delistedOn = row.date;
    }

    if (row.change === 'price' || row.change === 'correction') {
      changes.push({
        date: row.date,
        field: row.field,
        from: row.old_value,
        to: row.new_value,
        unit: row.unit,
        kind: row.change,
      });
    }

    if (row.change === 'listed' || row.change === 'price' || row.change === 'correction') {
      const rate = CHART_RATES.find((name) => name === row.field);
      const value = rate ? numeric(row.new_value) : null;
      if (rate && value !== null) series[rate].push({ date: row.date, value });
    }
  }

  return { listedOn, delistedOn, series, changes };
}

/** Whether a headline rate ever took more than one value: the only case a line says anything. */
export function hasChartableMove(view: ModelHistory): boolean {
  return CHART_RATES.some((rate) => new Set(view.series[rate].map((point) => point.value)).size > 1);
}

/** What each recorded rate is called on a page or a screen. */
export const RATE_LABEL: Readonly<Record<string, string>> = {
  input: 'Input',
  output: 'Output',
  cachedInput: 'Cached input',
  cacheWrite: 'Cache write',
  cacheWrite1h: 'Cache write (1 hour)',
  cacheStoragePerMillionTokenHour: 'Cache storage / hour',
  batchDiscount: 'Batch discount',
  batchCachedInputDiscount: 'Batch discount on cached input',
  'longContext.thresholdTokens': 'Long-context threshold',
  'longContext.input': 'Long-context input',
  'longContext.output': 'Long-context output',
  'intro.input': 'Intro input',
  'intro.output': 'Intro output',
  'intro.until': 'Intro rate ends',
};
