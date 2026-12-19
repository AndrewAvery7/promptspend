/**
 * Checks on `public/data/images.json` that need more than its own schema:
 * its fingerprint, and the line between it and the text catalog.
 *
 * Kept apart from `validate-catalog.ts` so the rules can be unit-tested
 * without reading the real files.
 */
import { imageCatalogHash, validateImageCatalog, type ImageCatalog } from '../../src/lib/images/types';
import type { PricingCatalog } from '../../src/lib/pricing/types';

export interface ImageSectionResult {
  errors: string[];
  summary: string;
}

export function validateImageSection(raw: unknown, text: PricingCatalog): ImageSectionResult {
  const errors = validateImageCatalog(raw);
  if (errors.length > 0) return { errors, summary: '' };
  const images = raw as ImageCatalog;

  const expected = imageCatalogHash(images);
  if (images.catalogHash !== expected) {
    errors.push(
      `catalogHash is ${images.catalogHash}; the file's prices hash to ${expected}. ` +
        'Set "catalogHash" to that value after a deliberate edit.',
    );
  }

  // One id, one section. A model id in both files would let a text tool and
  // an image page describe the same name with different units.
  const textIds = new Set(text.models.map((m) => m.id.toLowerCase()));
  for (const m of images.models) {
    for (const id of [m.id, m.vendorModelId]) {
      if (textIds.has(id.toLowerCase()))
        errors.push(`images/${m.id}: "${id}" is also a text-catalog model id`);
    }
  }

  // The provider list is shared: a lab is the same lab in every section.
  const textProviders = new Map(text.providers.map((p) => [p.id, p]));
  for (const p of images.providers) {
    const twin = textProviders.get(p.id);
    if (twin && (twin.name !== p.name || twin.country !== p.country)) {
      errors.push(
        `providers/${p.id}: listed as "${p.name}" (${p.country}) for images but "${twin.name}" (${twin.country}) for text`,
      );
    }
  }

  const flagged = images.models.filter((m) => m.provenance.needsReview).length;
  return {
    errors,
    summary:
      `✓ image catalog valid — ${images.models.length} models, ${images.providers.length} providers, ` +
      `${flagged} flagged for review, hash ${images.catalogHash} (separate from the text catalog)`,
  };
}
