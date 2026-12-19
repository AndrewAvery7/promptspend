/**
 * The cross-file checks every media section shares: its fingerprint, and the
 * line between it and the other catalogs. A model id lives in exactly one
 * section, and a lab is the same lab (name, country) in every section.
 */
import type { MediaProvider } from '../../packages/core/src/media/shared';
import type { PricingCatalog } from '../../src/lib/pricing/types';

export interface MediaSectionInput {
  /** Path prefix used in messages: "images" or "video". */
  section: string;
  catalogHash: string;
  expectedHash: string;
  providers: MediaProvider[];
  models: { id: string; vendorModelId: string }[];
}

/** Another media section already in the site, whose ids this one must not reuse. */
export interface OtherSection {
  section: string;
  models: { id: string; vendorModelId: string }[];
  providers: MediaProvider[];
}

export function crossCheckMediaSection(
  input: MediaSectionInput,
  text: PricingCatalog,
  others: OtherSection[] = [],
): string[] {
  const errors: string[] = [];
  if (input.catalogHash !== input.expectedHash) {
    errors.push(
      `catalogHash is ${input.catalogHash}; the file's prices hash to ${input.expectedHash}. ` +
        'Set "catalogHash" to that value after a deliberate edit.',
    );
  }

  // One id, one section. A model id in two files would let two tools describe
  // the same name with different units.
  const taken = new Map<string, string>();
  for (const m of text.models) taken.set(m.id.toLowerCase(), 'a text-catalog');
  for (const other of others)
    for (const m of other.models)
      for (const id of [m.id, m.vendorModelId]) taken.set(id.toLowerCase(), `an ${other.section}-catalog`);
  for (const m of input.models) {
    for (const id of new Set([m.id, m.vendorModelId])) {
      const where = taken.get(id.toLowerCase());
      if (where) errors.push(`${input.section}/${m.id}: "${id}" is also ${where} model id`);
    }
  }

  // The provider list is shared: a lab is the same lab in every section.
  const known = new Map<string, { name: string; country: string; where: string }>();
  for (const p of text.providers) known.set(p.id, { name: p.name, country: p.country, where: 'text' });
  for (const other of others)
    for (const p of other.providers)
      if (!known.has(p.id)) known.set(p.id, { name: p.name, country: p.country, where: other.section });
  for (const p of input.providers) {
    const twin = known.get(p.id);
    if (twin && (twin.name !== p.name || twin.country !== p.country)) {
      errors.push(
        `providers/${p.id}: listed as "${p.name}" (${p.country}) for ${input.section} but "${twin.name}" (${twin.country}) for ${twin.where}`,
      );
    }
  }
  return errors;
}
