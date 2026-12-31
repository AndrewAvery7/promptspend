/**
 * What one image or video price change, retirement or removal looks like, and
 * how it is worded. Apart from ./media-changes.ts, which finds them, because
 * the page renderer reads this and that file reads the page renderer's paths.
 */
import type { MediaKind } from './media-additions';

export interface MediaPriceMove {
  type: 'price' | 'correction';
  date: string;
  kind: MediaKind;
  id: string;
  name: string;
  vendor: string;
  /** The model's page, or null when it has none any more. */
  path: string | null;
  /** What the price is for, with its unit: "per image, 2K, high quality". */
  rate: string;
  from: number;
  to: number;
  /** The same two figures as they are printed. */
  fromText: string;
  toText: string;
  /** Fractional change, or null when the old price was zero. */
  change: number | null;
}

export interface MediaDeparture {
  /** `retired`: the vendor is ending it and its page stays. `removed`: its row is gone. */
  type: 'retired' | 'removed';
  date: string;
  kind: MediaKind;
  id: string;
  name: string;
  vendor: string;
  path: string | null;
  shutdownDate: string | null;
}

export type MediaPromotionEvent = 'started' | 'ended' | 'changed' | 'extended';

/** A discount on the list price, which itself does not move. */
export interface MediaPromotion {
  type: 'promotion';
  event: MediaPromotionEvent;
  date: string;
  kind: MediaKind;
  id: string;
  name: string;
  vendor: string;
  path: string | null;
  /** Whole percent off the standard price; for one that ended, what it was. */
  off: number;
  /** Its last day. Null when the vendor named none, or ended it before that day. */
  until: string | null;
}

export type MediaChange = MediaPriceMove | MediaDeparture | MediaPromotion;

export function isPriceMove(change: MediaChange): change is MediaPriceMove {
  return change.type === 'price' || change.type === 'correction';
}

/** "retired by its maker, shutdown date 2027-03-15", for the page and the feed alike. */
export function departurePhrase(d: Pick<MediaDeparture, 'type' | 'shutdownDate'>): string {
  const what = d.type === 'retired' ? 'retired by its maker' : 'no longer listed';
  return d.shutdownDate ? `${what}, shutdown date ${d.shutdownDate}` : what;
}

/** "promotion started: 25% off through 2027-01-31", for the page and the feed alike. */
export function promotionPhrase(p: Pick<MediaPromotion, 'event' | 'off' | 'until'>): string {
  const through = p.until ? ` through ${p.until}` : ', with no end date announced';
  switch (p.event) {
    case 'started':
      return `promotion started: ${p.off}% off${through}`;
    case 'changed':
      return `promotion changed: now ${p.off}% off${through}`;
    case 'extended':
      return `promotion extended: ${p.off}% off${through}`;
    case 'ended':
      return `promotion ended${p.until ? ` on ${p.until}` : ''}: the standard price applies again, after ${p.off}% off`;
  }
}
