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

export type MediaChange = MediaPriceMove | MediaDeparture;

export function isPriceMove(change: MediaChange): change is MediaPriceMove {
  return change.type === 'price' || change.type === 'correction';
}

/** "retired by its maker, shutdown date 2027-03-15", for the page and the feed alike. */
export function departurePhrase(d: Pick<MediaDeparture, 'type' | 'shutdownDate'>): string {
  const what = d.type === 'retired' ? 'retired by its maker' : 'no longer listed';
  return d.shutdownDate ? `${what}, shutdown date ${d.shutdownDate}` : what;
}
