/**
 * The daily vendor-page check, video section.
 *
 * The same reading as the image half (scripts/lib/media-check.ts), on the rows
 * of `public/data/video.json`: for each row, is the model named on its vendor
 * page, and is every per-second price it lists printed near that name?
 *
 *   all prices found near the name  -> confirmed; `lastVerified` moves to today
 *   name found, a price not found   -> mismatch: flagged for review
 *   name not found / page unread    -> unconfirmed; the row keeps its date
 *
 * It never writes a price and never fails the morning. Its warnings are
 * `[video]` ones and touch no text or image row. A current row not confirmed
 * for 30 days is flagged, as text and image rows are. And one thing the image
 * half does not need: an introductory offer whose end date has passed is
 * removed from its row, so an ended promotion is never shown as running.
 */
import { videoCatalogHash, type VideoCatalog, type VideoModel } from '../../src/lib/video/types';
import {
  applyConfirmations,
  applyReviewFlags,
  checkRows,
  groupRows,
  MEDIA_CHECK_SCHEMA_VERSION,
  priceSpellings,
  unreadPage,
  type MediaCheckItem,
  type MediaFlagChange,
  type MediaPageReport,
} from './media-check';

export interface VideoCheckReport {
  schemaVersion: number;
  section: 'video';
  checkedAt: string;
  confirmed: number;
  mismatched: number;
  unconfirmed: number;
  /** Rows whose ended introductory offer was removed this morning. */
  introsEnded: string[];
  pages: MediaPageReport[];
  items: MediaCheckItem[];
}

/** Video rows grouped by the page their price was read on, retired rows included. */
export function groupVideoRows(catalog: VideoCatalog, only?: string): Map<string, VideoModel[]> {
  return groupRows(catalog.models, only);
}

/** Runway prices in credits: "12 credits a second at $0.01 a credit". */
const CREDITS = /^(\d+(?:\.\d+)?) credits a second/;

/**
 * The figures the vendor's page must show next to a model's name.
 *
 * A listed or vendor-stated price is printed as dollars per second, or (Runway)
 * as credits per second. A calculated price is PromptSpend's arithmetic from
 * the vendor's worked examples, so the page cannot print it: what must be
 * there instead are the token rates the examples use.
 */
export function videoFiguresToConfirm(model: VideoModel): { what: string; spellings: string[] }[] {
  const out = new Map<string, string[]>();
  for (const price of model.prices) {
    if (price.basis === 'calculated') continue;
    const credits = CREDITS.exec(price.label ?? '');
    const what = `${price.resolution}${price.audio === 'any' ? '' : ` sound ${price.audio}`} $${price.usdPerSecond}/s`;
    out.set(what, credits ? [credits[1]!] : priceSpellings(price.usdPerSecond));
  }
  if (model.prices.some((price) => price.basis === 'calculated') && model.tokenRates) {
    const rates = model.tokenRates.byResolution ?? {
      any: model.tokenRates.videoPerMillion,
    };
    for (const [resolution, value] of Object.entries(rates)) {
      if (typeof value === 'number') out.set(`${resolution} token rate $${value}`, priceSpellings(value));
    }
  }
  return [...out].map(([what, spellings]) => ({ what, spellings }));
}

export function checkVideoRows(rows: VideoModel[], url: string, pageText: string): MediaCheckItem[] {
  return checkRows(rows, url, pageText, videoFiguresToConfirm);
}

export function unreadVideoPage(rows: VideoModel[], url: string, reason: string): MediaCheckItem[] {
  return unreadPage(rows, url, reason);
}

/** Moves `lastVerified` to today on confirmed rows. Prices are never touched. */
export function applyVideoConfirmations(
  catalog: VideoCatalog,
  items: MediaCheckItem[],
  checkedAt: Date,
): { catalog: VideoCatalog; bumped: string[] } {
  return applyConfirmations(catalog, items, checkedAt);
}

/** Raises and clears this check's own review flags; see applyReviewFlags. */
export function applyVideoReviewFlags(
  catalog: VideoCatalog,
  items: MediaCheckItem[],
  checkedAt: Date,
): { catalog: VideoCatalog; flagged: MediaFlagChange[]; cleared: string[] } {
  return applyReviewFlags(catalog, items, checkedAt, videoCatalogHash);
}

/**
 * Removes every introductory offer that ended before `checkedAt`'s day. The
 * prices underneath are the vendor's standard ones (an intro is never folded
 * in), so nothing else changes; the fingerprint is recomputed because it
 * covers the intro.
 */
export function stripEndedIntros(
  catalog: VideoCatalog,
  checkedAt: Date,
): { catalog: VideoCatalog; ended: string[] } {
  const isoDate = checkedAt.toISOString().slice(0, 10);
  const ended: string[] = [];
  const models = catalog.models.map((model) => {
    if (!model.intro || model.intro.until >= isoDate) return model;
    ended.push(model.id);
    const rest = { ...model };
    delete rest.intro;
    return rest;
  });
  if (ended.length === 0) return { catalog, ended };
  const next = { ...catalog, generatedAt: checkedAt.toISOString(), models };
  return { catalog: { ...next, catalogHash: videoCatalogHash(next) }, ended };
}

export function buildVideoReport(
  checkedAt: Date,
  pages: MediaPageReport[],
  items: MediaCheckItem[],
  introsEnded: string[] = [],
): VideoCheckReport {
  return {
    schemaVersion: MEDIA_CHECK_SCHEMA_VERSION,
    section: 'video',
    checkedAt: checkedAt.toISOString(),
    confirmed: items.filter((i) => i.status === 'confirmed').length,
    mismatched: items.filter((i) => i.status === 'mismatch').length,
    unconfirmed: items.filter((i) => i.status === 'unconfirmed').length,
    introsEnded,
    pages,
    items,
  };
}
