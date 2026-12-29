/**
 * Turning a catalog diff into the change set the alerts worker publishes.
 *
 * The internal diff reports every field, which is right for a changelog and
 * wrong for a notification: nobody wants an email because a tokenizer ratio was
 * refined or a review note was reworded. This is the filter that decides what
 * is worth interrupting somebody for.
 */

import { diffCatalogs } from './diff';
import { effectivePricing } from '../../packages/core/src/engine/cost';
import type { Model, PricingCatalog } from '../../src/lib/pricing/types';

export type ChangeKind = 'added' | 'removed' | 'price' | 'promotion';

export interface Rates {
  input: number;
  output: number;
}

/**
 * What a promotion has to do with a change.
 *
 * `started`, `ended` and `changed` always travel with a rate that moved (kind
 * `price`). `extended` is news about a rate that has not (kind `promotion`).
 * Those are the messages the owner chose to send. A promotion about to end, or
 * whose end was brought forward, is deliberately not one: the change itself is
 * announced when it happens.
 */
export type PromotionEvent = 'started' | 'ended' | 'changed' | 'extended';

export interface PromotionNote {
  event: PromotionEvent;
  /** The promotion's last day, `YYYY-MM-DD`. */
  until?: string;
  /** What the model costs without the promotion. */
  standard?: Rates;
}

export interface OutboundChange {
  modelId: string;
  displayName: string;
  provider: string;
  kind: ChangeKind;
  before?: Rates;
  after?: Rates;
  promotion?: PromotionNote;
}

/**
 * The moments the two catalogs are read at.
 *
 * A promotion that ends by date changes what somebody pays without changing
 * the file, so a comparison needs the time as well as the contents: the price
 * in force when subscribers were last told, against the price in force now.
 */
export interface ComparisonTimes {
  before: Date;
  after: Date;
}

function providerName(catalog: PricingCatalog | undefined, providerId: string | undefined): string {
  if (!catalog || !providerId) return 'unknown';
  return catalog.providers.find((provider) => provider.id === providerId)?.name ?? providerId;
}

/** The headline rates charged at a moment, by the same rule the site and API use. */
function ratesAt(model: Model, at: Date): Rates {
  const { input, output } = effectivePricing(model.pricing, at);
  return { input, output };
}

const sameRates = (a: Rates, b: Rates): boolean => a.input === b.input && a.output === b.output;

/**
 * Whether a promotion sets the headline price at a moment. Asked of
 * `effectivePricing` rather than read off a date field, so this keeps agreeing
 * with the site however a promotion's end comes to be recorded.
 */
function promotedAt(model: Model, at: Date): boolean {
  return model.pricing.intro !== undefined && !sameRates(ratesAt(model, at), model.pricing);
}

/**
 * Only what changes what somebody pays, or whether they can buy the model at
 * all: additions, removals, a headline rate that moved, and a promotion that
 * was extended.
 *
 * Two reductions matter. Per-field price changes are folded back into one entry
 * per model, so a model whose input and output both moved is one line rather
 * than two. And routing aliases are dropped: announcing `gpt-5.6` and
 * `gpt-5.6-sol` separately is telling the same news twice.
 */
export function buildOutboundChanges(
  previous: PricingCatalog | undefined,
  next: PricingCatalog,
  times: ComparisonTimes = sameMoment(),
): OutboundChange[] {
  const diff = diffCatalogs(previous, next);
  const priorById = new Map((previous?.models ?? []).map((model) => [model.id, model]));
  const nextById = new Map(next.models.map((model) => [model.id, model]));
  const changes: OutboundChange[] = [];

  for (const model of diff.added) {
    const full = nextById.get(model.id);
    if (!full || full.aliasOf) continue;
    const promotion = promotedAt(full, times.after) ? promotionNote('started', full) : undefined;
    changes.push({
      modelId: model.id,
      displayName: model.displayName,
      provider: providerName(next, full.providerId),
      kind: 'added',
      after: ratesAt(full, times.after),
      ...(promotion ? { promotion } : {}),
    });
  }

  for (const after of next.models) {
    const before = priorById.get(after.id);
    if (!before || after.aliasOf) continue;
    const change = compareModel(before, after, times);
    if (!change) continue;
    changes.push({
      modelId: after.id,
      displayName: after.displayName,
      provider: providerName(next, after.providerId),
      ...change,
    });
  }

  for (const model of diff.removed) {
    const full = priorById.get(model.id);
    if (full?.aliasOf) continue;
    changes.push({
      modelId: model.id,
      displayName: model.displayName,
      provider: providerName(previous, full?.providerId),
      kind: 'removed',
    });
  }

  return changes;
}

function sameMoment(): ComparisonTimes {
  const now = new Date();
  return { before: now, after: now };
}

function promotionNote(event: PromotionEvent, model: Model): PromotionNote {
  return {
    event,
    ...(model.pricing.intro ? { until: model.pricing.intro.until } : {}),
    standard: { input: model.pricing.input, output: model.pricing.output },
  };
}

function compareModel(
  before: Model,
  after: Model,
  times: ComparisonTimes,
): Pick<OutboundChange, 'kind' | 'before' | 'after' | 'promotion'> | null {
  const paid = ratesAt(before, times.before);
  const pays = ratesAt(after, times.after);
  const wasPromoted = promotedAt(before, times.before);
  const isPromoted = promotedAt(after, times.after);

  // Only the headline rates count. A cache-write rate moving is real, but it is
  // not what somebody signed up to be interrupted about.
  if (!sameRates(paid, pays)) {
    // A vendor that has switched a model off has no price for it, so its
    // promotion running out on the calendar is not news about what anyone pays.
    if (after.status === 'deprecated' && wasPromoted && !isPromoted) return null;

    let promotion: PromotionNote | undefined;
    if (isPromoted) promotion = promotionNote(wasPromoted ? 'changed' : 'started', after);
    // The ended promotion's date lives on the row that still carried it: the
    // sync removes a promotion from the catalog the morning after its last day.
    // Withdrawn early, that date is still to come and is not when it ended.
    else if (wasPromoted) {
      const until = before.pricing.intro!.until;
      const lapsed = until < times.after.toISOString().slice(0, 10);
      promotion = { event: 'ended', ...(lapsed ? { until } : {}) };
    }
    return { kind: 'price', before: paid, after: pays, ...(promotion ? { promotion } : {}) };
  }

  if (!wasPromoted || !isPromoted || after.status === 'deprecated') return null;

  if (after.pricing.intro!.until <= before.pricing.intro!.until) return null;
  return { kind: 'promotion', after: pays, promotion: promotionNote('extended', after) };
}
