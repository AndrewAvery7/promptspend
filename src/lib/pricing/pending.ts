/**
 * The words for a price change only one source has reported.
 *
 * The daily sync keeps the confirmed price and records the reported one in
 * `provenance.pendingChange`; the Compare table and the model's own page both
 * take their words from here, so they cannot describe one hold differently.
 */
import type { Model } from './types';

type Priced = Pick<Model, 'pricing' | 'provenance'>;
type Rates = { input: number; output: number; cachedInput?: number };

const show = (rates: Rates, withCached: boolean): string =>
  `$${rates.input} in / $${rates.output} out${withCached ? ` / $${rates.cachedInput} cached` : ''}`;

/** "Change reported Dec 29, awaiting confirmation". Kept apart from the full
 *  sentence because the calculator's first download carries only this. */
export function pendingLabel({ provenance }: Pick<Model, 'provenance'>): string | undefined {
  const on = provenance.pendingChange?.reportedOn;
  // UTC, so no reader's time zone moves the day.
  return (
    on &&
    `Change reported ${new Date(on).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}, awaiting confirmation`
  );
}

/** The label with one sentence giving both figures, for the generated pages. */
export function pendingChangeOf(model: Priced): { label: string; detail: string } | undefined {
  const pending = model.provenance.pendingChange;
  const label = pendingLabel(model);
  if (!pending || !label) return undefined;
  const { pricing } = model;
  const cachedMoved = pending.cachedInput !== undefined && pending.cachedInput !== pricing.cachedInput;
  return {
    label,
    detail:
      `One price feed now reports ${show(pending, cachedMoved)} per 1M tokens. The price shown here is the last ` +
      `confirmed one, ${show(pricing, cachedMoved && pricing.cachedInput !== undefined)}, and it stays until the ` +
      `vendor's own page or a second source agrees.`,
  };
}
