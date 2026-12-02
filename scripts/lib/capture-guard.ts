/**
 * The duplicate guard for vendor-wide capture.
 *
 * A maker rule takes any new row under a vendor's own label, and vendors often
 * list one model under two names: Mistral sells Mistral Medium 3.5 as both
 * `mistral-medium-3-5` and `mistral-medium-2604`. A second name for a model
 * already in the catalog would publish it twice. So a row a maker rule
 * captured (never one a named family captured) is held back, not published,
 * when the catalog already has a model from the same vendor at exactly the
 * same prices whose name is the same once version numbers are set aside.
 * The daily gap report names every held row, so a wrong hold is seen the same
 * day; a row that should go live after all gets a displayName override, which
 * the guard treats as a decision.
 *
 * Pure so it can be tested against fixtures.
 */
import type { PricingCatalog } from '../../src/lib/pricing/types';
import type { RawRate } from './normalize';

export interface HeldRow {
  id: string;
  sourceKey: string;
  inputPerMillion: number;
  outputPerMillion: number;
  /** The published model it looks like. */
  likelyDuplicateOf: string;
}

/** A name with its version numbers removed: `mistral/mistral-medium-2604` and "Mistral Medium 3.5" both → `mistral-medium`. */
export function versionlessName(name: string): string {
  const leaf = name.slice(name.lastIndexOf('/') + 1).replace(/^(global\.)?amazon\./, '');
  return leaf
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token !== '' && !/^v?\d+$/.test(token))
    .join('-');
}

export function holdLikelyDuplicates(args: {
  rates: readonly RawRate[];
  previous: PricingCatalog | null | undefined;
  /** Ids an override names: a decision already made, so never held. */
  decided: ReadonlySet<string>;
}): { kept: RawRate[]; held: HeldRow[] } {
  const { rates, previous, decided } = args;
  const published = previous?.models ?? [];
  const publishedIds = new Set(published.map((model) => model.id));
  const kept: RawRate[] = [];
  const held: HeldRow[] = [];

  for (const rate of rates) {
    if (!rate.auto || publishedIds.has(rate.id) || decided.has(rate.id)) {
      kept.push(rate);
      continue;
    }
    const stem = versionlessName(rate.sourceKey);
    const twin = published.find(
      (model) =>
        model.providerId === rate.providerId &&
        model.status !== 'deprecated' &&
        model.pricing.input === rate.inputPerMillion &&
        model.pricing.output === rate.outputPerMillion &&
        (model.pricing.cachedInput === undefined ||
          rate.cachedInputPerMillion === undefined ||
          model.pricing.cachedInput === rate.cachedInputPerMillion) &&
        versionlessName(model.displayName) === stem,
    );
    if (twin) {
      held.push({
        id: rate.id,
        sourceKey: rate.sourceKey,
        inputPerMillion: rate.inputPerMillion,
        outputPerMillion: rate.outputPerMillion,
        likelyDuplicateOf: twin.id,
      });
    } else {
      kept.push(rate);
    }
  }
  return { kept, held };
}
