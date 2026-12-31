/**
 * New image and video models, for the places that announce a new text model:
 * `/changes/`, the Atom feed and the Monday post (Andrew, 2026-12-30).
 *
 * The date is the one the page ledger recorded when the model's page first
 * appeared. A section's opening day is its starting catalog, not news, so
 * nothing from that day is listed, the same rule `/changes/` keeps for text.
 *
 * Each entry carries its own unit, because a price per image, per second and
 * per million tokens cannot stand in for one another. Nothing here opens a
 * price file: the build passes in the sections it has already built.
 */
import { formatImagePrice, fromPrice as fromImagePrice } from '../images/estimate';
import { formatVideoPrice, fromPrice as fromVideoPrice } from '../video/estimate';
import type { ImageModel } from '../images/types';
import type { VideoModel } from '../video/types';
import { IMAGES_LAUNCHED, type ImagePageSet } from './image-pages';
import type { PageLedger } from './ledger';
import { VIDEO_LAUNCHED, type VideoPageSet } from './video-pages';

export type MediaKind = 'image' | 'video';

export interface MediaAddition {
  kind: MediaKind;
  id: string;
  name: string;
  vendor: string;
  /** The model's page, from the site root. */
  path: string;
  /** The day its page was first published (YYYY-MM-DD). */
  date: string;
  /** The lowest price it publishes, in USD per image or per second of video. */
  usd: number;
  unit: 'image' | 'second';
  /** That price as text: "from $0.012 per image", or "$0.018 per image" when there is only one. */
  price: string;
  /** The maker's own release date, when it has been read. */
  releaseDate: string | null;
  retired: boolean;
}

/** "from $0.012 per image", or "$0.018 per image" when there is only one price. */
export function imagePriceText(model: ImageModel): string {
  const { usd } = fromImagePrice(model);
  const one = model.prices.every((p) => p.usd === usd);
  return `${one ? '' : 'from '}${formatImagePrice(usd)} per image`;
}

/** The same for video, per second. */
export function videoPriceText(model: VideoModel): string {
  const { usdPerSecond: usd } = fromVideoPrice(model);
  const one = model.prices.every((p) => p.usdPerSecond === usd);
  return `${one ? '' : 'from '}${formatVideoPrice(usd)} per second of video`;
}

/** A model's prices as they stood the day it was first listed, by id. */
export interface ListedPrices {
  images: ReadonlyMap<string, Pick<ImageModel, 'prices'>>;
  video: ReadonlyMap<string, Pick<VideoModel, 'prices'>>;
}

/**
 * Every image and video model added since its section opened, oldest first.
 *
 * With `listed`, each carries the price it arrived with, so a record of the
 * past does not change when the price later does. Without it, today's price.
 */
export function mediaAdditions(
  images: Pick<ImagePageSet, 'models'>,
  video: Pick<VideoPageSet, 'models'>,
  ledger: PageLedger,
  listed?: ListedPrices,
): MediaAddition[] {
  const out: MediaAddition[] = [];
  for (const { model, provider, path } of images.models) {
    const date = ledger[path]?.published;
    if (!date || date <= IMAGES_LAUNCHED) continue;
    const priced = { ...model, prices: listed?.images.get(model.id)?.prices ?? model.prices };
    const { usd } = fromImagePrice(priced);
    out.push({
      kind: 'image',
      id: model.id,
      name: model.displayName,
      vendor: provider.name,
      path,
      date,
      usd,
      unit: 'image',
      price: imagePriceText(priced),
      releaseDate: model.releaseDate ?? null,
      retired: model.status === 'deprecated',
    });
  }
  for (const { model, provider, path } of video.models) {
    const date = ledger[path]?.published;
    if (!date || date <= VIDEO_LAUNCHED) continue;
    const priced = { ...model, prices: listed?.video.get(model.id)?.prices ?? model.prices };
    const { usdPerSecond: usd } = fromVideoPrice(priced);
    out.push({
      kind: 'video',
      id: model.id,
      name: model.displayName,
      vendor: provider.name,
      path,
      date,
      usd,
      unit: 'second',
      price: videoPriceText(priced),
      releaseDate: model.releaseDate ?? null,
      retired: model.status === 'deprecated',
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
