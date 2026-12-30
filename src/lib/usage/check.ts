/** Prices a parsed usage file, and the same tokens on other models. */
import { effectivePricing } from '../engine/cost';
import { usageCost } from '../engine/usage';
import type { Catalog } from '../pricing/catalog';
import type { Model } from '../pricing/types';
import { swapCandidates } from '../select/cheaper';
import { tokensIn, type ParsedUsage, type UsageLine } from './parse';

/** A model to use instead, and what the same tokens cost on it. */
export interface Alternative {
  model: Model;
  /** At the price in force today. */
  cost: number;
  /** Set while that is a promotional price: its last day, and the cost once it ends. */
  promo: { until: string; after: number } | null;
}

export interface CheckedLine {
  line: UsageLine;
  model: Model;
  tokens: number;
  expected: number;
  notes: string[];
  /** The cheapest model scored at least as capable, or null when this is it. */
  cheapest: Alternative | null;
}

export interface CheckedBill {
  lines: CheckedLine[];
  /** Names in the file the catalog does not have, and so could not price. */
  unknown: string[];
  expected: number;
  /** What the priced usage on each service tier comes to, when the file has more than the default. */
  tiers: { name: string; expected: number }[];
  /** All the priced tokens on one other model, where that costs less: the cheapest from each of three vendors. */
  alternatives: Alternative[];
}

const plain = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');

/** "us.anthropic.claude-opus-5-6-v1:0", as Amazon Bedrock writes it, without what Bedrock adds. */
const BEDROCK = /^(?:(?:us|eu|apac|jp|au|global|us-gov)\.)?[a-z]+\.(?=[a-z])(.+?)(?:-v\d+(?::\d+)?)?$/;
const bedrockName = (name: string): string => BEDROCK.exec(name)?.[1] ?? name;

/**
 * The model a bill names, or undefined. A vendor adds a date or a path to the
 * name ("models/gemini-3.8-flash", "claude-sonnet-5-6-20260928"); those come
 * off. Nothing looser: a near match would price somebody's bill at another
 * model's rates.
 */
export function modelNamed(catalog: Catalog, name: string): Model | undefined {
  const whole = plain(name);
  const bare = whole.slice(whole.lastIndexOf('/') + 1);
  const undated = (id: string): string => id.replace(/[-@](20\d{6}|20\d\d-\d\d-\d\d|latest)$/, '');
  for (const id of [whole, bare, undated(bare), undated(bedrockName(bare))]) {
    const found =
      catalog.get(id) ??
      // Catalog ids carry the vendor in front: "gemini-gemini-3.8-flash".
      catalog.models.find((m) => m.id.slice(m.id.indexOf('-') + 1) === id) ??
      catalog.models.find((m) => plain(m.displayName) === id);
    if (found) return found;
  }
  return undefined;
}

export function checkUsage(catalog: Catalog, { lines, tiers }: ParsedUsage, asOf = new Date()): CheckedBill {
  const costOn = (model: Model, line: UsageLine) => usageCost(model, line, { batch: line.batch, asOf });
  /**
   * Those of the models that cost less than `than`, cheapest first. A promotion
   * ends, so a model has to be cheaper at its standard price to be suggested;
   * the promotional figure is shown beside it, never the reason for it.
   */
  const cheaper = (models: Model[], used: readonly UsageLine[], than: number): Alternative[] =>
    models
      .map((model) => {
        const { intro, ...standard } = model.pricing;
        const cost = used.reduce((sum, line) => sum + costOn(model, line).cost, 0);
        const promotional = intro !== undefined && effectivePricing(model.pricing, asOf) !== model.pricing;
        const after = promotional
          ? used.reduce((sum, line) => sum + costOn({ ...model, pricing: standard }, line).cost, 0)
          : cost;
        return { model, cost, promo: promotional ? { until: intro.until, after } : null };
      })
      .filter(({ cost, promo }) => Math.max(cost, promo?.after ?? 0) < than)
      .sort((a, b) => (a.promo?.after ?? a.cost) - (b.promo?.after ?? b.cost));
  const unknown = new Set<string>();
  const checked: CheckedLine[] = [];
  for (const line of lines) {
    const model = modelNamed(catalog, line.model);
    if (!model) {
      unknown.add(line.model);
      continue;
    }
    const { cost, fallbacks } = costOn(model, line);
    const cheapest =
      model.capabilityIndex === undefined
        ? undefined
        : cheaper(swapCandidates(catalog, model, model.capabilityIndex), [line], cost)[0];
    checked.push({
      line,
      model,
      tokens: tokensIn(line),
      expected: cost,
      notes: [
        ...fallbacks,
        ...(BEDROCK.test(plain(line.model))
          ? ['priced at the model maker’s own rates; Amazon can charge more for one region or area']
          : []),
        ...(model.pricing.longContext
          ? ['long prompts cost more, and totals do not show which were long']
          : []),
      ],
      cheapest: cheapest ?? null,
    });
  }

  const expected = checked.reduce((sum, line) => sum + line.expected, 0);

  // One model for everything has to be as capable as the most capable one used.
  const best = checked
    .filter(({ model }) => model.capabilityIndex !== undefined)
    .sort((a, b) => b.model.capabilityIndex! - a.model.capabilityIndex!)[0]?.model;
  const used = new Set(checked.map(({ model }) => model.id));
  const vendors = new Set<string>();
  const alternatives = cheaper(
    (best ? swapCandidates(catalog, best, best.capabilityIndex) : []).filter(
      (model) => !(checked.length === 1 && used.has(model.id)),
    ),
    checked.map(({ line }) => line),
    expected,
  )
    .filter(({ model }) => !vendors.has(model.providerId) && vendors.add(model.providerId))
    .slice(0, 3);

  return {
    lines: checked.sort((a, b) => b.expected - a.expected),
    unknown: [...unknown],
    expected,
    tiers: tiers
      .map(({ name, lines: rows }) => ({
        name,
        expected: rows.reduce((sum, line) => {
          const model = modelNamed(catalog, line.model);
          return model ? sum + costOn(model, line).cost : sum;
        }, 0),
      }))
      .sort((a, b) => b.expected - a.expected),
    alternatives,
  };
}
