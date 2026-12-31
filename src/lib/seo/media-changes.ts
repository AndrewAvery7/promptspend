/**
 * Image and video price changes, corrections, retirements and removals, for
 * `/changes/` and the Atom feed (Andrew, 2026-12-30). Additions are next door
 * in ./media-additions.ts.
 *
 * Replayed from every committed version of the two media price files, as
 * the text price history is from `pricing.json`, so nobody has to write a
 * change down twice.
 *
 * Whose move it was: these files are edited by hand, and the row says so
 * itself. `provenance.lastChanged` is the day the vendor's price last moved. A
 * price that moves together with it is the vendor's change; a price that moves
 * without it is PromptSpend putting its own figure right. The model's page
 * prints the same date, so the two cannot disagree.
 *
 * A price that is only newly recorded, or no longer recorded, is left out, as
 * it is for text: nobody's bill moved. A media row is archived, never deleted,
 * so a model normally leaves by being marked retired.
 *
 * A promotion is told on its own, because the list price underneath stays put.
 * It can end by date without the file changing, so versions are compared at a
 * moment, not only by content. The price alerts use the same comparison
 * (scripts/lib/notify-media.ts), so the page and an email cannot disagree.
 */
import { formatImagePrice } from '../images/estimate';
import type { ImageCatalog, ImageModel } from '../images/types';
import { formatVideoPrice } from '../video/estimate';
import type { VideoCatalog, VideoModel } from '../video/types';
import { IMAGES_LAUNCHED } from './image-pages';
import type { MediaKind } from './media-additions';
import type { MediaChange, MediaPromotion } from './media-change';
import { VIDEO_LAUNCHED } from './video-pages';

/** One committed version of a media price file. */
export interface MediaVersion<C> {
  /** ISO timestamp of the commit. */
  committedAt: string;
  catalog: C;
}

interface Rate {
  value: number;
  text: string;
  /** The vendor's token rate behind the per-image or per-second figures. */
  behind?: true;
}

type Rates = Map<string, Rate>;

const perMillion = (usd: number): string => `$${usd >= 1 ? usd.toFixed(2) : usd}`;

function imageRates(model: ImageModel): Rates {
  const rates: Rates = new Map();
  const tiers = new Set(model.prices.map((p) => p.quality)).size > 1;
  for (const p of model.prices) {
    const parts = ['per image'];
    if (p.size !== 'any') parts.push(p.size);
    if (tiers) parts.push(`${p.quality} quality`);
    rates.set(parts.join(', '), { value: p.usd, text: formatImagePrice(p.usd) });
  }
  if (model.inputImage)
    rates.set('per input image', {
      value: model.inputImage.usd,
      text: formatImagePrice(model.inputImage.usd),
    });
  const t = model.tokenRates;
  const token = (what: string, usd: number | undefined, behind?: true): void => {
    if (usd !== undefined)
      rates.set(`per 1M ${what} tokens`, {
        value: usd,
        text: perMillion(usd),
        ...(behind ? { behind } : {}),
      });
  };
  token('image output', t?.imageOutputPerMillion, true);
  token('image input', t?.imageInputPerMillion);
  token('text input', t?.textInputPerMillion);
  token('text output', t?.textOutputPerMillion);
  batch(rates, model.batchFactor);
  return rates;
}

function videoRates(model: VideoModel): Rates {
  const rates: Rates = new Map();
  const second = (rate: string, usd: number): void => {
    rates.set(rate, { value: usd, text: formatVideoPrice(usd) });
  };
  for (const p of model.prices) {
    const parts = ['per second'];
    if (p.resolution !== 'any') parts.push(p.resolution);
    if (p.audio !== 'any') parts.push(p.audio === 'on' ? 'with sound' : 'no sound');
    second(parts.join(', '), p.usdPerSecond);
  }
  if (model.inputVideo?.usdPerSecond !== undefined)
    second('per second of input video', model.inputVideo.usdPerSecond);
  for (const [resolution, usd] of Object.entries(model.inputVideo?.byResolution ?? {}))
    second(`per second of input video${resolution === 'any' ? '' : `, ${resolution}`}`, usd);
  if (model.inputImageUsd !== undefined) second('per input image', model.inputImageUsd);
  const t = model.tokenRates;
  if (t) {
    const byResolution = Object.entries(t.byResolution ?? {});
    // `videoPerMillion` is then only the lowest of them.
    const video: [string, number][] = byResolution.length > 0 ? byResolution : [['any', t.videoPerMillion]];
    for (const [resolution, usd] of video)
      rates.set(`per 1M video tokens${resolution === 'any' ? '' : `, ${resolution}`}`, {
        value: usd,
        text: perMillion(usd),
        behind: true,
      });
    if (t.textInputPerMillion !== undefined)
      rates.set('per 1M text input tokens', {
        value: t.textInputPerMillion,
        text: perMillion(t.textInputPerMillion),
      });
  }
  batch(rates, model.batchFactor);
  return rates;
}

function batch(rates: Rates, factor: number | undefined): void {
  if (factor !== undefined)
    rates.set('batch price, as a share of the standard price', {
      value: factor,
      text: `${Number((factor * 100).toFixed(1))}%`,
    });
}

type MediaModel = ImageModel | VideoModel;

export interface MediaCatalog<M> {
  providers: { id: string; name: string }[];
  models: M[];
}

/** What sets one media section apart from the other. */
export interface MediaSection<M> {
  kind: MediaKind;
  launched: string;
  root: string;
  rates: (model: M) => Rates;
}

export const IMAGE_SECTION: MediaSection<ImageModel> = {
  kind: 'image',
  launched: IMAGES_LAUNCHED,
  root: '/images/',
  rates: imageRates,
};

export const VIDEO_SECTION: MediaSection<VideoModel> = {
  kind: 'video',
  launched: VIDEO_LAUNCHED,
  root: '/video/',
  rates: videoRates,
};

/** A price file, and the moment to read it at. */
export interface MediaState<M> {
  catalog: MediaCatalog<M>;
  at: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// UTC, the day the text history and the daily check use.
const dayOf = (at: Date): string => at.toISOString().slice(0, 10);
const dayAfter = (day: string): string => dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS));

interface Running {
  off: number;
  until: string | null;
}

/**
 * The promotion a model is sold at, at a moment.
 *
 * Vendors name a last day and no time zone, so a dated one runs until 12:00 UTC
 * the day after, when that day is over everywhere (as for text alerts,
 * scripts/lib/promotion-end.ts). While its row is flagged for review the end is
 * in doubt, so it is taken to be running still.
 */
export function promotionAt(
  model: Pick<MediaModel, 'intro' | 'openPromo' | 'status' | 'provenance'>,
  at: Date,
): Running | null {
  if (model.status === 'deprecated') return null;
  const { intro, openPromo, provenance } = model;
  const off = (factor: number): number => Math.round((1 - factor) * 100);
  const over = Date.parse(`${intro?.until}T12:00:00Z`) + DAY_MS;
  if (intro && (provenance.needsReview || at.getTime() < over))
    return { off: off(intro.factor), until: intro.until };
  return openPromo ? { off: off(openPromo.factor), until: null } : null;
}

function promotionNews(
  was: Running | null,
  now: Running | null,
): Pick<MediaPromotion, 'event' | 'off' | 'until'> | null {
  if (!now) return was && { event: 'ended', ...was };
  if (!was) return { event: 'started', ...now };
  if (was.off !== now.off) return { event: 'changed', ...now };
  // An end brought forward is told when it ends, not before.
  const longer = was.until !== null && (now.until === null || now.until > was.until);
  return longer ? { event: 'extended', ...now } : null;
}

/** Everything that happened to one section between two moments, additions apart. */
export function compareMedia<M extends MediaModel>(
  from: MediaState<M>,
  to: MediaState<M>,
  { kind, root, rates }: MediaSection<M>,
  /** Models that have a page to link to. */
  built: ReadonlySet<string> = new Set(to.catalog.models.map((m) => m.id)),
): MediaChange[] {
  const out: MediaChange[] = [];
  const date = dayOf(to.at);
  const vendors = new Map(
    [...from.catalog.providers, ...to.catalog.providers].map((p) => [p.id, p.name] as const),
  );
  const common = (model: M) => ({
    date,
    kind,
    id: model.id,
    name: model.displayName,
    vendor: vendors.get(model.providerId) ?? '',
    path: built.has(model.id) ? `${root}${model.id}/` : null,
  });
  const now = new Map(to.catalog.models.map((m) => [m.id, m]));
  const known = new Set(from.catalog.models.map((m) => m.id));

  // A model that arrives on sale: its "added" line gives the standard price.
  for (const model of to.catalog.models) {
    const running = known.has(model.id) ? null : promotionAt(model, to.at);
    if (running) out.push({ type: 'promotion', event: 'started', ...common(model), ...running });
  }

  for (const before of from.catalog.models) {
    const after = now.get(before.id);
    if (!after) {
      out.push({ type: 'removed', ...common(before), shutdownDate: before.shutdownDate ?? null });
      continue;
    }
    const old = rates(before);
    const moved = [...rates(after)].flatMap(([rate, next]) => {
      const was = old.get(rate);
      return was && was.value !== next.value ? [{ rate, was, next }] : [];
    });
    // A token rate and the figures worked out from it are one change, told once.
    const figureMoved = moved.some(({ rate }) => /^per (image|second)(,|$)/.test(rate));
    const vendorMoved =
      after.provenance.lastChanged !== undefined &&
      after.provenance.lastChanged !== before.provenance.lastChanged;
    for (const { rate, was, next } of moved) {
      if (next.behind && figureMoved) continue;
      const same = was.text === next.text;
      out.push({
        type: vendorMoved ? 'price' : 'correction',
        ...common(after),
        rate,
        from: was.value,
        to: next.value,
        fromText: same ? `$${was.value}` : was.text,
        toText: same ? `$${next.value}` : next.text,
        change: was.value === 0 ? null : (next.value - was.value) / was.value,
      });
    }

    if (after.status === 'deprecated') {
      // Its promotion goes with it: one piece of news, not two.
      if (before.status !== 'deprecated')
        out.push({ type: 'retired', ...common(after), shutdownDate: after.shutdownDate ?? null });
      continue;
    }
    const news = promotionNews(promotionAt(before, from.at), promotionAt(after, to.at));
    if (!news) continue;
    // One that ran its course ended on its own last day. One withdrawn early
    // still carries a date that has not come, which is not when it ended.
    const lapsed = news.event === 'ended' && news.until !== null && news.until < date;
    out.push({
      type: 'promotion',
      ...common(after),
      ...news,
      ...(lapsed ? { date: dayAfter(news.until!) } : news.event === 'ended' ? { until: null } : {}),
    });
  }
  return out;
}

function replay<M extends MediaModel>(
  versions: readonly MediaVersion<MediaCatalog<M>>[],
  section: MediaSection<M>,
  asOf: Date | undefined,
): MediaChange[] {
  const states = versions.map(({ committedAt, catalog }) => ({ catalog, at: new Date(committedAt) }));
  const last = states.at(-1);
  if (!last) return [];
  // The newest version again, read today: a promotion may have run out since.
  if (asOf && asOf > last.at) states.push({ catalog: last.catalog, at: asOf });
  const built = new Set(last.catalog.models.map((m) => m.id));
  return states.flatMap((state, i) => {
    const previous = states[i - 1];
    // The opening day is the section being filled in, not news.
    if (!previous || dayOf(state.at) <= section.launched) return [];
    return compareMedia(previous, state, section, built);
  });
}

/** Each model as its first committed version had it. */
export function firstListed<M extends { id: string }>(
  versions: readonly MediaVersion<{ models: M[] }>[],
): Map<string, M> {
  const first = new Map<string, M>();
  for (const { catalog } of versions)
    for (const model of catalog.models) if (!first.has(model.id)) first.set(model.id, model);
  return first;
}

/** Every image and video change since its section opened, oldest first. */
export function mediaChanges(
  images: readonly MediaVersion<ImageCatalog>[],
  video: readonly MediaVersion<VideoCatalog>[],
  /** The day being built for, so a promotion that ran out by date is seen. */
  asOf?: Date,
): MediaChange[] {
  return [...replay(images, IMAGE_SECTION, asOf), ...replay(video, VIDEO_SECTION, asOf)].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}
