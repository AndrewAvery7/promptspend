/**
 * Image and video news for the alerts Worker.
 *
 * The same comparison `/changes/` uses (src/lib/seo/media-changes.ts), so an
 * email and the page cannot disagree. A price per image and one per second
 * cannot be written as input and output per million tokens, so each change
 * carries its figures in a `media` part of its own, already in words.
 *
 * This file is handed catalogs; it opens none.
 */
import {
  compareMedia,
  IMAGE_SECTION,
  VIDEO_SECTION,
  type MediaCatalog,
  type MediaSection,
  type MediaState,
} from '../../src/lib/seo/media-changes';
import { imagePriceText, videoPriceText } from '../../src/lib/seo/media-additions';
import { isPriceMove } from '../../src/lib/seo/media-change';
import type { ImageModel } from '../../src/lib/images/types';
import type { VideoModel } from '../../src/lib/video/types';
import type { MediaNews, OutboundChange } from './notify';

export interface MediaCatalogs {
  image?: MediaCatalog<ImageModel>;
  video?: MediaCatalog<VideoModel>;
}

function sectionChanges<M extends ImageModel | VideoModel>(
  from: MediaState<M>,
  to: MediaState<M>,
  section: MediaSection<M>,
  priceText: (model: M) => string,
): OutboundChange[] {
  const out: OutboundChange[] = [];
  const known = new Set(from.catalog.models.map((m) => m.id));
  const vendors = new Map(to.catalog.providers.map((p) => [p.id, p.name]));

  for (const model of to.catalog.models) {
    // One listed only for the record cannot be bought, so it is no news.
    if (known.has(model.id) || model.status === 'deprecated') continue;
    out.push({
      modelId: model.id,
      displayName: model.displayName,
      provider: vendors.get(model.providerId) ?? model.providerId,
      kind: 'added',
      media: { section: section.kind, price: priceText(model) },
    });
  }

  // One entry per model and kind of news, however many of its rates moved.
  const moved = new Map<string, NonNullable<MediaNews['moves']>>();
  for (const change of compareMedia(from, to, section)) {
    const model = { modelId: change.id, displayName: change.name, provider: change.vendor || 'unknown' };
    if (isPriceMove(change)) {
      const { rate, from: was, to: now, fromText, toText } = change;
      const move = { rate, from: was, to: now, fromText, toText };
      const already = moved.get(change.id);
      if (already) {
        already.push(move);
        continue;
      }
      const moves = [move];
      moved.set(change.id, moves);
      out.push({
        ...model,
        kind: 'price',
        media: {
          section: section.kind,
          moves,
          ...(change.type === 'correction' ? { correction: true as const } : {}),
        },
      });
    } else if (change.type === 'promotion') {
      out.push({
        ...model,
        kind: 'promotion',
        promotion: { event: change.event, ...(change.until ? { until: change.until } : {}) },
        media: { section: section.kind, off: change.off },
      });
    } else {
      out.push({
        ...model,
        kind: 'removed',
        media: {
          section: section.kind,
          departure: change.type,
          ...(change.shutdownDate ? { shutdownDate: change.shutdownDate } : {}),
        },
      });
    }
  }
  return out;
}

/** A section with no file at the earlier moment is new, and its contents are not news. */
export function buildMediaChanges(
  before: MediaCatalogs,
  after: MediaCatalogs,
  times: { before: Date; after: Date },
): OutboundChange[] {
  return [
    ...(before.image && after.image
      ? sectionChanges(
          { catalog: before.image, at: times.before },
          { catalog: after.image, at: times.after },
          IMAGE_SECTION,
          imagePriceText,
        )
      : []),
    ...(before.video && after.video
      ? sectionChanges(
          { catalog: before.video, at: times.before },
          { catalog: after.video, at: times.after },
          VIDEO_SECTION,
          videoPriceText,
        )
      : []),
  ];
}

/** What a visitor sees of a model that an alert can be about. */
const shown = (model: ImageModel | VideoModel | undefined): string => {
  if (!model) return 'absent';
  const { prices, tokenRates, intro, openPromo, status, shutdownDate } = model;
  const inputs = [
    'inputImage' in model ? model.inputImage : null,
    'inputVideo' in model ? model.inputVideo : null,
    'inputImageUsd' in model ? model.inputImageUsd : null,
  ];
  return JSON.stringify([prices, tokenRates, inputs, intro, openPromo, status, shutdownDate]);
};

/** The announced models the live site does not show as announced yet. */
export function mediaNotYetLive(
  changes: readonly OutboundChange[],
  announced: MediaCatalogs,
  live: MediaCatalogs,
): string[] {
  const find = (catalogs: MediaCatalogs, section: 'image' | 'video', id: string) =>
    [...(catalogs[section]?.models ?? [])].find((m) => m.id === id);
  return changes
    .filter(
      ({ media, modelId }) =>
        media && shown(find(announced, media.section, modelId)) !== shown(find(live, media.section, modelId)),
    )
    .map((change) => change.displayName);
}
