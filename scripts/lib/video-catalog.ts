/**
 * Checks on the video catalog that need more than its own schema: its
 * fingerprint, and the line between it and the text and image catalogs.
 *
 * Kept apart from `validate-catalog.ts` so the rules can be unit-tested
 * without reading the real files.
 */
import { validateVideoCatalog, videoCatalogHash, type VideoCatalog } from '../../src/lib/video/types';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import { crossCheckMediaSection, type OtherSection } from './media-section';

export interface VideoSectionResult {
  errors: string[];
  summary: string;
}

export function validateVideoSection(
  raw: unknown,
  text: PricingCatalog,
  images: OtherSection,
): VideoSectionResult {
  const errors = validateVideoCatalog(raw);
  if (errors.length > 0) return { errors, summary: '' };
  const video = raw as VideoCatalog;
  errors.push(
    ...crossCheckMediaSection(
      {
        section: 'video',
        catalogHash: video.catalogHash,
        expectedHash: videoCatalogHash(video),
        providers: video.providers,
        models: video.models,
      },
      text,
      [images],
    ),
  );
  const flagged = video.models.filter((m) => m.provenance.needsReview).length;
  return {
    errors,
    summary:
      `✓ video catalog valid — ${video.models.length} models, ${video.providers.length} providers, ` +
      `${flagged} flagged for review, hash ${video.catalogHash} (separate from the text and image catalogs)`,
  };
}
