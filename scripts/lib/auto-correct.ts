/**
 * Correcting our own record when two sources agree it is wrong.
 *
 * A price read by a person on the vendor's page outranks the feed, which is
 * right until the vendor changes it: then the page and the feed both print the
 * new number and we kept the old one until somebody edited a file. Mistral
 * Large 4 showed about double its real price for eight days that way.
 *
 * The owner's rule (2026-12-29): the daily routine may correct a price by
 * itself when the vendor's own page and the feed agree, and must log it
 * publicly every time. Everything less clear than that stays with a person: a
 * promotion on either side, a move of more than half, or any other stored
 * figure of the row that today's page no longer prints, since a vendor that
 * moves the headline rates usually moves the cache and long-prompt rates too.
 * The new figures must also have been found on the page in plain code, so an
 * AI's misreading that happens to match the feed cannot become a price.
 */
import type { PriceEvidence } from '../../src/lib/pricing/evidence';
import { storedFigures } from '../../src/lib/pricing/evidence';
import { CHANGE_REVIEW_THRESHOLD, moveSize } from './merge';
import type { Override, RawRate } from './normalize';
import { closeEnough, type VendorCheckReport } from './vendor-check';

export const AUTO_CORRECTION_NOTE = 'corrected automatically, two sources';

export interface AutoCorrection {
  id: string;
  from: { input: number; output: number; cachedInput?: number };
  to: { input: number; output: number; cachedInput?: number };
  url: string;
}

const HEADLINE = new Set(['input', 'output', 'cachedInput']);

export function autoCorrect(input: {
  overrides: readonly Override[];
  litellm: readonly RawRate[];
  vendorCheck: VendorCheckReport | undefined;
  evidence: PriceEvidence | undefined;
  isoDate: string;
}): {
  overrides: Override[];
  corrections: AutoCorrection[];
  vendorCheck: VendorCheckReport | undefined;
  evidence: PriceEvidence | undefined;
} {
  const { overrides, litellm, vendorCheck, evidence, isoDate } = input;
  const feeds = new Map(litellm.map((rate) => [rate.id, rate]));
  const readings = new Map((vendorCheck?.items ?? []).map((item) => [item.id, item]));
  const corrections: AutoCorrection[] = [];

  const next = overrides.map((override): Override => {
    const reading = readings.get(override.id);
    const feed = feeds.get(override.id);
    const page = reading?.page;
    const pricing = override.pricing;
    if (reading?.status !== 'mismatch' || !page || !feed || !override.vendorVerified) return override;
    if (typeof pricing?.input !== 'number' || typeof pricing.output !== 'number') return override;
    if (reading.pagePromo || pricing.intro || override.openPromo) return override;

    if (!closeEnough(page.input, feed.inputPerMillion) || !closeEnough(page.output, feed.outputPerMillion)) {
      return override;
    }
    // A cached rate counts as agreed only when both sources print it. One we
    // publish and neither side confirms is a figure for a person.
    const cachedAgrees =
      page.cachedInput !== undefined &&
      feed.cachedInputPerMillion !== undefined &&
      closeEnough(page.cachedInput, feed.cachedInputPerMillion);
    if (pricing.cachedInput !== undefined && !cachedAgrees) return override;
    const cachedInput = pricing.cachedInput !== undefined ? page.cachedInput : undefined;

    const moves = [
      moveSize(pricing.input, page.input),
      moveSize(pricing.output, page.output),
      ...(pricing.cachedInput !== undefined && cachedInput !== undefined
        ? [moveSize(pricing.cachedInput, cachedInput)]
        : []),
    ];
    if (moves.some((move) => move > CHANGE_REVIEW_THRESHOLD)) return override;

    const proof = reading.proof ?? [];
    const to = {
      input: page.input,
      output: page.output,
      ...(cachedInput !== undefined ? { cachedInput } : {}),
    };
    const printed = storedFigures(to).every(({ field, value }) =>
      proof.some((entry) => entry.field === field && entry.value === value),
    );
    if (!printed) return override;

    const provedToday = new Set(
      (evidence?.models[override.id] ?? [])
        .filter((entry) => entry.verifiedOn === isoDate)
        .map((entry) => `${entry.field}=${entry.value}`),
    );
    const restStands = storedFigures({ ...pricing, input: pricing.input, output: pricing.output })
      .filter(({ field }) => !HEADLINE.has(field))
      .every(({ field, value }) => provedToday.has(`${field}=${value}`));
    if (!restStands) return override;

    corrections.push({
      id: override.id,
      from: {
        input: pricing.input,
        output: pricing.output,
        ...(pricing.cachedInput !== undefined ? { cachedInput: pricing.cachedInput } : {}),
      },
      to,
      url: reading.url,
    });
    return { ...override, pricing: { ...pricing, ...to }, lastVerified: isoDate };
  });

  if (corrections.length === 0) return { overrides: [...overrides], corrections, vendorCheck, evidence };
  // The disagreement was with the old figure, and is settled.
  const corrected = new Set(corrections.map((item) => item.id));
  const items = vendorCheck!.items.map((item) =>
    corrected.has(item.id)
      ? { ...item, status: 'confirmed' as const, detail: `${item.detail}; ${AUTO_CORRECTION_NOTE}` }
      : item,
  );
  const count = (status: string): number => items.filter((item) => item.status === status).length;
  // The proof of the old figures goes; the lines that prove the new ones take
  // their place, so the published date for each is today's.
  const proofs = Object.fromEntries(
    corrections.map(({ id }) => [
      id,
      [
        ...(readings.get(id)?.proof ?? []),
        ...(evidence?.models[id] ?? []).filter((entry) => !HEADLINE.has(entry.field)),
      ],
    ]),
  );
  return {
    overrides: next,
    corrections,
    evidence: evidence && { ...evidence, models: { ...evidence.models, ...proofs } },
    vendorCheck: {
      ...vendorCheck!,
      items,
      confirmed: count('confirmed'),
      mismatched: count('mismatch'),
      unconfirmed: count('unconfirmed'),
    },
  };
}

/** The public record of each correction, one line per model in the changelog. */
export function correctionLines(corrections: readonly AutoCorrection[]): string {
  const show = (rate: AutoCorrection['to']): string =>
    `$${rate.input}/$${rate.output}${rate.cachedInput !== undefined ? ` (cached $${rate.cachedInput})` : ''}`;
  return corrections
    .map(
      ({ id, from, to, url }) =>
        `- **Corrected** \`${id}\` — ${show(from)} → ${show(to)}, ${AUTO_CORRECTION_NOTE}: ` +
        `the vendor's page (${url}) and the price feed\n`,
    )
    .join('');
}
