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
  /** For one that ended: the day after its end on which the vendor's page showed the standard price. */
  checkedOn?: string;
}

/**
 * An image or video model's part of a change, in its own unit. A contract with
 * `worker/src/changes.ts`, which checks it. See `notify-media.ts`.
 */
export interface MediaNews {
  section: 'image' | 'video';
  /** For a new model: "from $0.012 per image". */
  price?: string;
  /** For a price that moved: every rate that did, as printed. */
  moves?: { rate: string; from: number; to: number; fromText: string; toText: string }[];
  /** PromptSpend's own record was wrong; the vendor's price did not move. */
  correction?: true;
  /** For a promotion: whole percent off the standard price. */
  off?: number;
  /** For kind `removed`: the vendor is ending it, or its row is gone. */
  departure?: 'retired' | 'removed';
  shutdownDate?: string;
}

export interface OutboundChange {
  modelId: string;
  displayName: string;
  provider: string;
  kind: ChangeKind;
  before?: Rates;
  after?: Rates;
  promotion?: PromotionNote;
  /** Present on image and video models only, which have no `before` or `after`. */
  media?: MediaNews;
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

/** A promotion that is over by the record, whether or not that may be said yet. */
export interface LapsedPromotion {
  intro: NonNullable<Model['pricing']['intro']>;
  /** Taken off the record before its last day. */
  withdrawn: boolean;
  announceFrom: Date;
}

/**
 * Promotions whose end is not to be announced yet, by model id, at each of the
 * two moments. See `promotion-end.ts`, which decides.
 */
export interface HeldPromotions {
  before: ReadonlyMap<string, LapsedPromotion>;
  after: ReadonlyMap<string, LapsedPromotion>;
  /** Of those that may be announced: the day the vendor's page confirmed the standard price. */
  checkedOn: Map<string, string>;
}

const NOTHING_HELD: HeldPromotions = { before: new Map(), after: new Map(), checkedOn: new Map() };

/** One model as subscribers have it: the row, and the moment to read its price at. */
interface Known {
  model: Model;
  at: Date;
}

/** With a held promotion put back and read on its last day, which is what they were told. */
function knownAs(model: Model, at: Date, held: LapsedPromotion | undefined): Known {
  if (!held) return { model, at };
  return {
    model: { ...model, pricing: { ...model.pricing, intro: held.intro } },
    at: new Date(`${held.intro.until}T12:00:00Z`),
  };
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
  held: HeldPromotions = NOTHING_HELD,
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
    // Not to be announced as over yet, so nothing about this price is.
    if (held.after.has(after.id)) continue;
    const change = compareModel(
      knownAs(before, times.before, held.before.get(after.id)),
      { model: after, at: times.after },
      held.checkedOn.get(after.id),
    );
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
  { model: before, at: beforeAt }: Known,
  { model: after, at: afterAt }: Known,
  checkedOn?: string,
): Pick<OutboundChange, 'kind' | 'before' | 'after' | 'promotion'> | null {
  const paid = ratesAt(before, beforeAt);
  const pays = ratesAt(after, afterAt);
  const wasPromoted = promotedAt(before, beforeAt);
  const isPromoted = promotedAt(after, afterAt);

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
      const lapsed = until < afterAt.toISOString().slice(0, 10);
      promotion = {
        event: 'ended',
        ...(lapsed ? { until, ...(checkedOn ? { checkedOn } : {}) } : {}),
      };
    }
    return { kind: 'price', before: paid, after: pays, ...(promotion ? { promotion } : {}) };
  }

  if (!wasPromoted || !isPromoted || after.status === 'deprecated') return null;

  if (after.pricing.intro!.until <= before.pricing.intro!.until) return null;
  return { kind: 'promotion', after: pays, promotion: promotionNote('extended', after) };
}
