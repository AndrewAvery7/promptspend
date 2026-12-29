/**
 * The daily vendor-page check, image section.
 *
 * Text rows are read by a model with a strict extraction schema (see
 * vendor-check.ts). Image prices are simpler to recognize: a short list of
 * dollar figures next to a model name. So this half needs no model and no key.
 * It reads each vendor page that `public/data/images.json` cites and asks,
 * for each row: is the model named on the page, and does every one of its
 * per-image prices appear near that name?
 *
 *   all prices found near the name  -> confirmed; `lastVerified` moves to today
 *   name found, a price not found   -> mismatch: the page disagrees with the
 *                                      record, and the row is flagged for review
 *   name not found / page unread    -> unconfirmed; the row keeps its date
 *
 * Like the text check it never writes a price and never fails the morning,
 * and its warnings are its own: an image page that changes layout raises an
 * `[images]` warning and touches no text row. A disagreement is raised the way
 * a text `vendor-page-mismatch` is: `needsReview` on the row (shown on its
 * page) and a note in the morning's review issue. The same 30-day backstop as
 * text applies: a current row not confirmed for 30 days is flagged too.
 */
import { imageCatalogHash, type ImageCatalog, type ImageModel } from '../../src/lib/images/types';
import type { MediaRowBase } from '../../packages/core/src/media/shared';

/** What the reading needs of a row, image or video: its names and its provenance. */
export type CheckableRow = Pick<
  MediaRowBase,
  'id' | 'vendorModelId' | 'displayName' | 'status' | 'provenance'
>;
/** The figures a row's page must print, as `figuresToConfirm` returns them. */
export type FigureList = { what: string; spellings: string[] }[];

export const MEDIA_CHECK_SCHEMA_VERSION = 1;
/** How far after a mention of the model its prices may sit. Pricing tables
 *  put a row's figures within a few hundred characters of its name. */
export const PRICE_WINDOW_CHARS = 2500;

export type MediaCheckStatus = 'confirmed' | 'mismatch' | 'unconfirmed';

/** The same limit the text sync uses (`VENDOR_REVIEW_MAX_AGE_DAYS` in merge.ts). */
export const IMAGE_REVIEW_MAX_AGE_DAYS = 30;
/** Review notes this check writes, so it clears only its own. A note a person
 *  wrote by hand is left alone until a person removes it. */
export const MISMATCH_NOTE = 'vendor-page-mismatch';
export const STALE_NOTE = 'vendor-verification-stale';

export interface MediaCheckItem {
  id: string;
  url: string;
  status: MediaCheckStatus;
  detail: string;
}

export interface MediaPageReport {
  url: string;
  ok: boolean;
  note: string;
  modelIds: string[];
  /** The day (YYYY-MM-DD) the page stopped giving this check anything; see check-health.ts. */
  failingSince?: string;
}

export interface MediaCheckReport {
  schemaVersion: number;
  section: 'images';
  checkedAt: string;
  confirmed: number;
  mismatched: number;
  unconfirmed: number;
  pages: MediaPageReport[];
  items: MediaCheckItem[];
}

/** Image rows grouped by the page their price was read on, deprecated rows
 *  included: an archived row's page can still be read for its record. */
export function groupImageRows(catalog: ImageCatalog, only?: string): Map<string, ImageModel[]> {
  return groupRows(catalog.models, only);
}

/** Any section's rows grouped by the page their price was read on. */
export function groupRows<T extends CheckableRow>(rows: readonly T[], only?: string): Map<string, T[]> {
  const needle = only?.toLowerCase();
  const pages = new Map<string, T[]>();
  for (const model of rows) {
    const url = model.provenance.verifiedUrl;
    if (needle && !url.toLowerCase().includes(needle) && !model.id.toLowerCase().includes(needle)) continue;
    pages.set(url, [...(pages.get(url) ?? []), model]);
  }
  return pages;
}

/** The ways a vendor page may print one dollar figure: 0.02 as "0.02" or "0.020". */
export function priceSpellings(usd: number): string[] {
  const exact = String(Number(usd.toPrecision(6)));
  const spellings = new Set([exact]);
  const [, decimals = ''] = exact.split('.');
  for (let width = decimals.length + 1; width <= 4; width += 1) spellings.add(usd.toFixed(width));
  return [...spellings];
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s_]+/g, ' ');
}

/** Every position the page names this model: its API id or its display name. */
function mentions(page: string, model: CheckableRow): number[] {
  // The display name is also looked for with hyphens for spaces: ByteDance's
  // worked examples print "Dreamina-Seedance-2.0" for "Seedance 2.0".
  const names = [model.vendorModelId, model.displayName, model.displayName.replace(/ /g, '-')]
    .map(normalize)
    .filter((n, i, all) => n.length >= 3 && all.indexOf(n) === i);
  const found: number[] = [];
  for (const name of names) {
    let at = page.indexOf(name);
    while (at !== -1) {
      found.push(at);
      at = page.indexOf(name, at + 1);
    }
  }
  return found.sort((a, b) => a - b);
}

/** Whether `spelling` appears as a whole number in `text` (so "0.02" does not match inside "0.025"). */
export function containsFigure(text: string, spelling: string): boolean {
  const escaped = spelling.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^0-9.])${escaped}(?![0-9])`).test(text);
}

/**
 * The figures the vendor's page must show next to a model's name.
 *
 * A listed or vendor-stated price is printed as dollars per image, or (where the
 * vendor's own wording is "per 1,000 images") as dollars per thousand. A
 * calculated price is PromptSpend's arithmetic, so the page cannot print it:
 * what must be there instead are the token rates it was calculated from.
 */
export function figuresToConfirm(model: ImageModel): { what: string; spellings: string[] }[] {
  const out: { what: string; spellings: string[] }[] = [];
  for (const price of model.prices) {
    if (price.basis === 'calculated') continue;
    const spellings = priceSpellings(price.usd);
    if (/per 1,000 images/i.test(price.label ?? '')) spellings.push(...priceSpellings(price.usd * 1000));
    out.push({ what: `${price.size} ${price.quality} $${price.usd}`, spellings });
  }
  if (model.prices.some((price) => price.basis === 'calculated') && model.tokenRates) {
    for (const [key, value] of Object.entries(model.tokenRates)) {
      if (typeof value === 'number') out.push({ what: `${key} $${value}`, spellings: priceSpellings(value) });
    }
  }
  return out;
}

export function checkImageRows(rows: ImageModel[], url: string, pageText: string): MediaCheckItem[] {
  return checkRows(rows, url, pageText, figuresToConfirm);
}

/** Any section's rows against one page, with that section's own figures. */
export function checkRows<T extends CheckableRow>(
  rows: readonly T[],
  url: string,
  pageText: string,
  figures: (model: T) => FigureList,
): MediaCheckItem[] {
  const page = normalize(pageText);
  return rows.map((model) => {
    const at = mentions(page, model);
    if (at.length === 0) {
      return {
        id: model.id,
        url,
        status: 'unconfirmed',
        detail: `the page does not name ${model.vendorModelId} or "${model.displayName}"`,
      };
    }
    const windows = at.map((start) => page.slice(start, start + PRICE_WINDOW_CHARS));
    const found = (spellings: string[]) => windows.some((w) => spellings.some((s) => containsFigure(w, s)));
    const checks = figures(model);
    const missing = checks.filter((check) => !found(check.spellings));
    if (missing.length === 0) {
      return {
        id: model.id,
        url,
        status: 'confirmed',
        detail: `all ${checks.length} figure(s) found next to the model's name`,
      };
    }
    return {
      id: model.id,
      url,
      status: 'mismatch',
      detail: `named on the page, but not found near it: ${missing.map((m) => m.what).join(', ')}`,
    };
  });
}

export function unreadImagePage(rows: ImageModel[], url: string, reason: string): MediaCheckItem[] {
  return unreadPage(rows, url, reason);
}

export function unreadPage(rows: readonly CheckableRow[], url: string, reason: string): MediaCheckItem[] {
  return rows.map((model) => ({
    id: model.id,
    url,
    status: 'unconfirmed',
    detail: `page could not be read: ${reason}`,
  }));
}

/** Moves `lastVerified` to `isoDate` on confirmed rows. Prices are never touched,
 *  so the catalog's fingerprint stays the same. */
export function applyImageConfirmations(
  catalog: ImageCatalog,
  items: MediaCheckItem[],
  checkedAt: Date,
): { catalog: ImageCatalog; bumped: string[] } {
  return applyConfirmations(catalog, items, checkedAt);
}

/** Any section's catalog: `lastVerified` moves on confirmed rows, nothing else. */
export function applyConfirmations<C extends { generatedAt: string; models: CheckableRow[] }>(
  catalog: C,
  items: MediaCheckItem[],
  checkedAt: Date,
): { catalog: C; bumped: string[] } {
  const isoDate = checkedAt.toISOString().slice(0, 10);
  const confirmed = new Set(items.filter((i) => i.status === 'confirmed').map((i) => i.id));
  const bumped: string[] = [];
  const models = catalog.models.map((model) => {
    if (!confirmed.has(model.id) || model.provenance.lastVerified >= isoDate) return model;
    bumped.push(model.id);
    return { ...model, provenance: { ...model.provenance, lastVerified: isoDate } };
  });
  if (bumped.length === 0) return { catalog, bumped };
  return { catalog: { ...catalog, generatedAt: checkedAt.toISOString(), models }, bumped };
}

export function buildMediaReport(
  checkedAt: Date,
  pages: MediaPageReport[],
  items: MediaCheckItem[],
): MediaCheckReport {
  return {
    schemaVersion: MEDIA_CHECK_SCHEMA_VERSION,
    section: 'images',
    checkedAt: checkedAt.toISOString(),
    confirmed: items.filter((i) => i.status === 'confirmed').length,
    mismatched: items.filter((i) => i.status === 'mismatch').length,
    unconfirmed: items.filter((i) => i.status === 'unconfirmed').length,
    pages,
    items,
  };
}

export interface MediaFlagChange {
  id: string;
  note: string;
}
export type ImageFlagChange = MediaFlagChange;

function ourNote(note: string | undefined): boolean {
  return note !== undefined && (note.startsWith(MISMATCH_NOTE) || note.startsWith(STALE_NOTE));
}

/**
 * Raise and clear review flags from the morning's reading. Run after
 * `applyImageConfirmations`, so a row confirmed today is not counted stale.
 *
 *   mismatch                        -> flagged, with the missing figures
 *   current, unconfirmed 30+ days   -> flagged as stale
 *   confirmed, flagged by this check -> flag cleared
 *
 * Deprecated rows are frozen and never flagged. A flag a person set by hand
 * (any other note) is never cleared here. `catalogHash` is recomputed when a
 * flag moves, because the hash covers `needsReview`.
 */
export function applyImageReviewFlags(
  catalog: ImageCatalog,
  items: MediaCheckItem[],
  checkedAt: Date,
): { catalog: ImageCatalog; flagged: ImageFlagChange[]; cleared: string[] } {
  return applyReviewFlags(catalog, items, checkedAt, imageCatalogHash);
}

/** Any section's catalog, with that section's own fingerprint (which covers `needsReview`). */
export function applyReviewFlags<
  C extends { generatedAt: string; catalogHash: string; models: CheckableRow[] },
>(
  catalog: C,
  items: MediaCheckItem[],
  checkedAt: Date,
  hash: (catalog: C) => string,
): { catalog: C; flagged: MediaFlagChange[]; cleared: string[] } {
  const isoDate = checkedAt.toISOString().slice(0, 10);
  const byId = new Map(items.map((item) => [item.id, item]));
  const flagged: MediaFlagChange[] = [];
  const cleared: string[] = [];
  const models = catalog.models.map((model) => {
    if (model.status === 'deprecated') return model;
    const item = byId.get(model.id);
    const pr = model.provenance;
    const age = Math.floor(
      (Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${pr.lastVerified}T00:00:00Z`)) / 86_400_000,
    );
    let note: string | undefined;
    if (item?.status === 'mismatch') {
      note = `${MISMATCH_NOTE}: the vendor page read on ${isoDate} names the model, but not this price (${item.detail.replace(/^named on the page, but not found near it: /, '')})`;
    } else if (age > IMAGE_REVIEW_MAX_AGE_DAYS) {
      note = `${STALE_NOTE}: not confirmed on the vendor's page for ${age} days`;
    }
    if (note !== undefined) {
      if (pr.needsReview && !ourNote(pr.reviewNote)) return model;
      if (pr.needsReview && pr.reviewNote?.split(':')[0] === note.split(':')[0]) return model;
      flagged.push({ id: model.id, note });
      return { ...model, provenance: { ...pr, needsReview: true, reviewNote: note } };
    }
    if (item?.status === 'confirmed' && pr.needsReview && ourNote(pr.reviewNote)) {
      cleared.push(model.id);
      const rest = { ...pr };
      delete rest.needsReview;
      delete rest.reviewNote;
      return { ...model, provenance: rest };
    }
    return model;
  });
  if (flagged.length === 0 && cleared.length === 0) return { catalog, flagged, cleared };
  const next = { ...catalog, generatedAt: checkedAt.toISOString(), models };
  return { catalog: { ...next, catalogHash: hash(next) }, flagged, cleared };
}
