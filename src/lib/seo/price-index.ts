/**
 * The LLM API Price Index: one number for what a flagship model costs, one for
 * what a budget model costs, month by month.
 *
 * The hard part is comparing like with like. The catalog has grown from a dozen
 * labs to two dozen, so the middle price of "every model we list" moves when we
 * add a lab, not only when a vendor changes a price. Three rules keep that out:
 *
 *  - The panel is fixed: the labs that were in the first catalog. A lab added
 *    later never joins, so adding one cannot move the index.
 *  - Each lab counts once, through one flagship and one budget model, so a lab
 *    that lists thirty models weighs the same as one that lists two.
 *  - Only models with a capability score can stand for a lab. Without that, an
 *    old, cheap model added late would look like a price cut.
 *
 * Prices are blended (three parts input, one part output), standard list, never
 * introductory. A price later found to be wrong is corrected in the months it
 * was wrong for, so a correction never shows up as a price move.
 */
import type { Model, PricingCatalog } from '../pricing/types';
import type { HistoryRow } from '../pricing/history';
import { blendedPricing } from './pages';

/** A catalog as it stood on a day. */
export interface DatedCatalog {
  /** UTC day it was committed. */
  date: string;
  catalog: PricingCatalog;
}

export interface IndexMember {
  providerId: string;
  provider: string;
  modelId: string;
  model: string;
  /** Dollars per million tokens, three parts input to one part output. */
  blended: number;
}

export interface IndexPoint {
  /** `2026-08`. */
  month: string;
  /** The day the figures are for: the month's last day on record. */
  asOf: string;
  /** Median across the panel, in dollars per million tokens. */
  flagship: number;
  budget: number;
  flagships: IndexMember[];
  budgets: IndexMember[];
  /** Set when a later correction moved this month's figures: what they were first recorded as, and why. */
  restated?: {
    flagship: number;
    budget: number;
    because: { model: string; correctedOn: string }[];
  };
}

export interface IndexMove {
  modelId: string;
  model: string;
  provider: string;
  from: number;
  to: number;
  /** Fraction: -0.5 is half the price. */
  change: number;
}

export interface PriceIndex {
  /** The labs in the panel, by name. */
  panel: { id: string; name: string }[];
  /** Oldest first; the last one is the month in progress. */
  points: IndexPoint[];
  /** List prices that moved in the newest month that has any, biggest first. */
  moves: { month: string; from: string; to: string; increases: IndexMove[]; cuts: IndexMove[] };
  /** Models whose list price went up or down since the record began. */
  sinceStart: { from: string; increases: number; cuts: number };
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return Number.NaN;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * A recorded rate as we know it now: if the next thing that happened to it was a
 * correction, the old figure was our mistake and the corrected one applied.
 */
function corrected(rows: readonly HistoryRow[], field: string, value: number, date: string): number {
  let rate = value;
  for (const row of rows) {
    if (row.field !== field || row.date <= date) continue;
    if (row.change === 'correction' && row.new_value !== '') rate = Number(row.new_value);
    else if (row.change === 'price') break;
  }
  return rate;
}

/** The latest day a correction reached back past `date` for this model, if one did. */
function correctedOn(rows: readonly HistoryRow[], date: string): string | undefined {
  return rows
    .filter((row) => row.date > date && row.change === 'correction' && /^(in|out)put$/.test(row.field))
    .map((row) => row.date)
    .sort()
    .at(-1);
}

/** Whether two figures differ once printed in dollars and cents. */
const printsDifferently = (a: number, b: number): boolean => a.toFixed(2) !== b.toFixed(2);

/** A month's figures beside what they were before corrections, when that changes what the page prints. */
function withRestatement(now: IndexPoint, recorded: IndexPoint, rows: readonly HistoryRow[]): IndexPoint {
  if (!printsDifferently(now.flagship, recorded.flagship) && !printsDifferently(now.budget, recorded.budget))
    return now;
  const before = new Map([...recorded.flagships, ...recorded.budgets].map((m) => [m.modelId, m.blended]));
  const because = new Map<string, { model: string; correctedOn: string }>();
  for (const member of [...now.flagships, ...now.budgets]) {
    if (before.get(member.modelId) === member.blended) continue;
    const on = correctedOn(
      rows.filter((row) => row.model_id === member.modelId),
      now.asOf,
    );
    if (on) because.set(member.modelId, { model: member.model, correctedOn: on });
  }
  return {
    ...now,
    restated: { flagship: recorded.flagship, budget: recorded.budget, because: [...because.values()] },
  };
}

type Blend = (model: Model, date: string) => number;

function blender(rows: readonly HistoryRow[]): Blend {
  const byModel = new Map<string, HistoryRow[]>();
  for (const row of rows) {
    const list = byModel.get(row.model_id);
    if (list) list.push(row);
    else byModel.set(row.model_id, [row]);
  }
  return (model, date) => {
    const own = byModel.get(model.id) ?? [];
    return blendedPricing({
      ...model.pricing,
      input: corrected(own, 'input', model.pricing.input, date),
      output: corrected(own, 'output', model.pricing.output, date),
    });
  };
}

const onSale = (model: Model): boolean =>
  model.status === 'current' && model.specialty === undefined && model.aliasOf === undefined;

/** The last catalog on or before the end of each month, oldest first. */
function monthEnds(catalogs: readonly DatedCatalog[]): DatedCatalog[] {
  const last = new Map<string, DatedCatalog>();
  for (const entry of catalogs) {
    const month = entry.date.slice(0, 7);
    const held = last.get(month);
    if (!held || entry.date >= held.date) last.set(month, entry);
  }
  return [...last.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function point(entry: DatedCatalog, panel: PriceIndex['panel'], blend: Blend): IndexPoint {
  const flagships: IndexMember[] = [];
  const budgets: IndexMember[] = [];
  for (const lab of panel) {
    const models = entry.catalog.models
      .filter((model) => model.providerId === lab.id && onSale(model) && model.capabilityIndex !== undefined)
      .map((model) => ({ model, blended: blend(model, entry.date) }));
    // A tie on score goes to the dearer model: the vendor's own flagship.
    const [top] = [...models].sort(
      (a, b) =>
        b.model.capabilityIndex! - a.model.capabilityIndex! ||
        b.blended - a.blended ||
        a.model.id.localeCompare(b.model.id),
    );
    const [low] = [...models].sort(
      (a, b) =>
        a.blended - b.blended ||
        b.model.capabilityIndex! - a.model.capabilityIndex! ||
        a.model.id.localeCompare(b.model.id),
    );
    const member = (row: NonNullable<typeof top>): IndexMember => ({
      providerId: lab.id,
      provider: lab.name,
      modelId: row.model.id,
      model: row.model.displayName,
      blended: row.blended,
    });
    if (top) flagships.push(member(top));
    if (low) budgets.push(member(low));
  }
  return {
    month: entry.date.slice(0, 7),
    asOf: entry.date,
    flagship: median(flagships.map((row) => row.blended)),
    budget: median(budgets.map((row) => row.blended)),
    flagships,
    budgets,
  };
}

function movesBetween(from: DatedCatalog, to: DatedCatalog, blend: Blend): IndexMove[] {
  const before = new Map(from.catalog.models.filter(onSale).map((model) => [model.id, model]));
  const names = new Map(to.catalog.providers.map((provider) => [provider.id, provider.name]));
  return to.catalog.models.filter(onSale).flatMap((model) => {
    const old = before.get(model.id);
    if (!old) return [];
    const was = blend(old, from.date);
    const now = blend(model, to.date);
    if (!(was > 0) || Math.abs(now - was) < 1e-9) return [];
    return [
      {
        modelId: model.id,
        model: model.displayName,
        provider: names.get(model.providerId) ?? model.providerId,
        from: was,
        to: now,
        change: now / was - 1,
      },
    ];
  });
}

export function buildPriceIndex(catalogs: readonly DatedCatalog[], rows: readonly HistoryRow[]): PriceIndex {
  const ends = monthEnds(catalogs);
  const start = [...catalogs].sort((a, b) => a.date.localeCompare(b.date))[0];
  const newest = ends.at(-1);
  if (!start || !newest) throw new Error('the price index needs at least one catalog');
  const blend = blender(rows);
  const names = new Map(newest.catalog.providers.map((provider) => [provider.id, provider.name]));
  const panel = [...new Set(start.catalog.models.filter(onSale).map((model) => model.providerId))]
    .map((id) => ({ id, name: names.get(id) ?? id }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // The newest month with a move in it: on the 1st there is usually none yet.
  let moves: PriceIndex['moves'] = {
    month: newest.date.slice(0, 7),
    from: start.date,
    to: newest.date,
    increases: [],
    cuts: [],
  };
  for (let i = ends.length - 1; i > 0; i -= 1) {
    const found = movesBetween(ends[i - 1]!, ends[i]!, blend);
    if (found.length === 0) continue;
    moves = {
      month: ends[i]!.date.slice(0, 7),
      from: ends[i - 1]!.date,
      to: ends[i]!.date,
      increases: found
        .filter((m) => m.change > 0)
        .sort((a, b) => b.change - a.change || a.model.localeCompare(b.model)),
      cuts: found
        .filter((m) => m.change < 0)
        .sort((a, b) => a.change - b.change || a.model.localeCompare(b.model)),
    };
    break;
  }
  const all = movesBetween(start, newest, blend);
  const asRecorded = blender([]);
  return {
    panel,
    points: ends.map((entry) =>
      withRestatement(point(entry, panel, blend), point(entry, panel, asRecorded), rows),
    ),
    moves,
    sinceStart: {
      from: start.date,
      increases: all.filter((m) => m.change > 0).length,
      cuts: all.filter((m) => m.change < 0).length,
    },
  };
}

/** The index as a small table: one row a month. */
export function priceIndexCsv(index: PriceIndex): string {
  const round = (value: number): string => String(Number(value.toFixed(4)));
  return `${[
    'month,as_of,flagship_median_usd_per_million,budget_median_usd_per_million,labs',
    ...index.points.map((p) =>
      [p.month, p.asOf, round(p.flagship), round(p.budget), p.flagships.length].join(','),
    ),
  ].join('\n')}\n`;
}
