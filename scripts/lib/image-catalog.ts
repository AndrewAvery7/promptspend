/**
 * Checks on `public/data/images.json` that need more than its own schema:
 * its fingerprint, and the line between it and the text catalog.
 *
 * Kept apart from `validate-catalog.ts` so the rules can be unit-tested
 * without reading the real files.
 */
import { imageCatalogHash, validateImageCatalog, type ImageCatalog } from '../../src/lib/images/types';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import { crossCheckMediaSection } from './media-section';

export interface ImageSectionResult {
  errors: string[];
  summary: string;
}

export function validateImageSection(raw: unknown, text: PricingCatalog): ImageSectionResult {
  const errors = validateImageCatalog(raw);
  if (errors.length > 0) return { errors, summary: '' };
  const images = raw as ImageCatalog;
  errors.push(
    ...crossCheckMediaSection(
      {
        section: 'images',
        catalogHash: images.catalogHash,
        expectedHash: imageCatalogHash(images),
        providers: images.providers,
        models: images.models,
      },
      text,
    ),
  );
  const flagged = images.models.filter((m) => m.provenance.needsReview).length;
  return {
    errors,
    summary:
      `✓ image catalog valid — ${images.models.length} models, ${images.providers.length} providers, ` +
      `${flagged} flagged for review, hash ${images.catalogHash} (separate from the text catalog)`,
  };
}
