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
 * it is for text: nobody's bill moved. So is a promotion starting or ending,
 * because the list price underneath stays put. A media row is archived, never
 * deleted, so a model normally leaves by being marked retired.
 */
import { formatImagePrice } from '../images/estimate';
import type { ImageCatalog, ImageModel } from '../images/types';
import { formatVideoPrice } from '../video/estimate';
import type { VideoCatalog, VideoModel } from '../video/types';
import { IMAGES_LAUNCHED } from './image-pages';
import type { MediaKind } from './media-additions';
import type { MediaChange } from './media-change';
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

interface Section<M> {
  kind: MediaKind;
  launched: string;
  root: string;
  rates: (model: M) => Rates;
}

function replay<M extends ImageModel | VideoModel>(
  versions: readonly MediaVersion<{ providers: { id: string; name: string }[]; models: M[] }>[],
  { kind, launched, root, rates }: Section<M>,
): MediaChange[] {
  const out: MediaChange[] = [];
  const built = new Set(versions.at(-1)?.catalog.models.map((m) => m.id));
  for (const [i, version] of versions.entries()) {
    const previous = versions[i - 1]?.catalog;
    // UTC, the day the text history and the daily check use.
    const date = new Date(version.committedAt).toISOString().slice(0, 10);
    // The opening day is the section being filled in, not news.
    if (!previous || date <= launched) continue;
    const vendors = new Map(
      [...previous.providers, ...version.catalog.providers].map((p) => [p.id, p.name] as const),
    );
    const now = new Map(version.catalog.models.map((m) => [m.id, m]));
    for (const before of previous.models) {
      const after = now.get(before.id);
      const model = after ?? before;
      const common = {
        date,
        kind,
        id: model.id,
        name: model.displayName,
        vendor: vendors.get(model.providerId) ?? '',
        path: built.has(model.id) ? `${root}${model.id}/` : null,
      };
      if (!after) {
        out.push({ type: 'removed', ...common, shutdownDate: before.shutdownDate ?? null });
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
          ...common,
          rate,
          from: was.value,
          to: next.value,
          fromText: same ? `$${was.value}` : was.text,
          toText: same ? `$${next.value}` : next.text,
          change: was.value === 0 ? null : (next.value - was.value) / was.value,
        });
      }
      if (before.status !== 'deprecated' && after.status === 'deprecated')
        out.push({ type: 'retired', ...common, shutdownDate: after.shutdownDate ?? null });
    }
  }
  return out;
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
): MediaChange[] {
  return [
    ...replay(images, { kind: 'image', launched: IMAGES_LAUNCHED, root: '/images/', rates: imageRates }),
    ...replay(video, { kind: 'video', launched: VIDEO_LAUNCHED, root: '/video/', rates: videoRates }),
  ].sort((a, b) => a.date.localeCompare(b.date));
}
