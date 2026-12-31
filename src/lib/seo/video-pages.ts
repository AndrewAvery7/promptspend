/**
 * The video section's pages: `/video/` (every video model and the estimator),
 * `/video/<id>/` (one model), `/video/compare/` and `/video/compare/<a>-vs-<b>/`.
 *
 * Built from `public/data/video.json` alone, never from the text or image
 * catalogs: a video model is priced per second of video, a text model per
 * token and an image model per picture, and they never share a table, a
 * ranking or a "cheaper" suggestion (see src/lib/video/no-mixing.test.ts). The
 * one place they meet is a provider's page, which lists that provider's video
 * models in a table of their own.
 *
 * Like every generated page, each is complete without JavaScript: the
 * estimator's default figures are drawn here, and `src/chrome/video-estimator.ts`
 * only recomputes them as a visitor changes the inputs.
 */
import { PRIVATE_BOX_HTML } from '../analytics/private-box';
import {
  ESTIMATOR_RESOLUTIONS,
  ESTIMATOR_SOUND,
  estimateVideo,
  formatVideoPrice,
  fromPrice,
  headlinePrice,
  lookupPrice,
  RESOLUTION_ORDER,
  resolutionsOf,
  type EstimateInput,
} from '../video/estimate';
import type { VideoCatalog, VideoModel, VideoPrice, VideoProvider, VideoResolution } from '../video/types';
import { introActive } from '../../../packages/core/src/media/shared';
import type { Faq } from './faq';
import { acrossOptions, modelMenus } from './media-parts';
import { longList, verdictCard } from './price-cards';
import { inBrackets } from './figures';
import { fingerprint, recordedPairs, resolveLastmod, type LedgerPage, type PageLedger } from './ledger';
import { fitDescription } from './pages';
import { retirementSentence, retirementStatus } from './retirement';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  faqLd,
  faqSection,
  href,
  VIDEO_ROOT,
  layout,
  type Crumb,
  type RenderContext,
} from './render';

/** The day the video section was published: the earliest any page's `lastmod` can be. */
export const VIDEO_LAUNCHED = '2026-12-19';
export const VIDEO_COMPARE_ROOT = `${VIDEO_ROOT}compare/`;
/** How many models the estimator sets side by side. */
export const ESTIMATOR_SLOTS = 4;
/** What the estimator opens on: a short clip with sound at 720p, which most models price. */
export const DEFAULT_ESTIMATE: EstimateInput = {
  clipsPerMonth: 100,
  secondsPerClip: 8,
  resolution: '720p',
  sound: 'on',
  inputSecondsPerClip: 0,
};
/** The clip length the examples and comparisons are worked in. */
const EXAMPLE_SECONDS = DEFAULT_ESTIMATE.secondsPerClip;

export interface VideoModelPage {
  /** The whole video catalog, for this page's estimator. */
  catalogRef: VideoCatalog;
  model: VideoModel;
  provider: VideoProvider;
  path: string;
  /** Fingerprint of the page's material content, for the page ledger. */
  print: string;
  lastmod: string;
  title: string;
  description: string;
  /** Other video models priced nearest at the headline figure, for the estimator. */
  neighbours: VideoModel[];
  comparisons: { path: string; label: string }[];
}

export interface VideoComparisonPage {
  a: VideoModelPage;
  b: VideoModelPage;
  slug: string;
  path: string;
  print: string;
  lastmod: string;
  title: string;
  description: string;
}

export interface VideoPageSet {
  catalog: VideoCatalog;
  index: {
    path: string;
    print: string;
    lastmod: string;
    title: string;
    description: string;
  };
  compareIndex: {
    path: string;
    print: string;
    lastmod: string;
    title: string;
    description: string;
  };
  models: VideoModelPage[];
  comparisons: VideoComparisonPage[];
}

function providerOf(catalog: VideoCatalog, model: VideoModel): VideoProvider {
  const provider = catalog.providers.find((p) => p.id === model.providerId);
  if (!provider) throw new Error(`video model ${model.id} names unknown provider ${model.providerId}`);
  return provider;
}

function lastmodOf(model: VideoModel): string {
  const changed = model.provenance.lastChanged;
  return changed && changed > VIDEO_LAUNCHED ? changed : VIDEO_LAUNCHED;
}

/**
 * What a reader came to a video page for: the model's name, provider, status
 * and every price, without the dates the daily check moves. The page ledger
 * (src/lib/seo/ledger.ts) re-dates a page only when this changes.
 */
function materialPrint(model: VideoModel): string {
  return fingerprint(
    JSON.parse(
      JSON.stringify(model, (key, value: unknown) =>
        key === 'lastVerified' || key === 'lastChecked' || key === 'releaseDate' ? undefined : value,
      ),
    ),
  );
}

function newest(dates: readonly string[]): string {
  return dates.reduce((a, b) => (b > a ? b : a), VIDEO_LAUNCHED);
}

/** Models a reader can still choose: not retired, and able to make a video from a prompt. */
function comparable(model: VideoModel): boolean {
  return model.status !== 'deprecated' && !model.editOnly;
}

/** The `count` other-provider models priced nearest to `model` at its headline figure. */
function nearest(model: VideoModel, pool: readonly VideoModel[], count: number): VideoModel[] {
  const own = headlinePrice(model).usdPerSecond;
  return pool
    .filter((other) => other.id !== model.id && other.providerId !== model.providerId && comparable(other))
    .sort(
      (x, y) =>
        Math.abs(headlinePrice(x).usdPerSecond - own) - Math.abs(headlinePrice(y).usdPerSecond - own) ||
        x.id.localeCompare(y.id),
    )
    .slice(0, count);
}

export function comparisonSlug(a: string, b: string): string {
  const [first, second] = [a, b].sort();
  return `${first}-vs-${second}`;
}

/** Short enough for a search result: titles stay under 70 characters, descriptions within 160. */
function clip(text: string, max: number): string {
  // Measured as the page carries it: check:seo counts an apostrophe as `&#39;`.
  let out = text;
  while (escapeHtml(out).length > max) out = `${out.slice(0, out.length - 2).trimEnd()}…`;
  return out;
}

export interface BuildVideoPagesOptions {
  /**
   * The page ledger (data/published-pages.json). With it, every page's
   * `lastmod` is the date its content last changed, and a comparison that has
   * ever been published keeps being built while both its models are listed.
   */
  ledger?: PageLedger;
}

export function buildVideoPages(catalog: VideoCatalog, options: BuildVideoPagesOptions = {}): VideoPageSet {
  const { ledger } = options;
  const today = newest([catalog.generatedAt.slice(0, 10)]);
  /** The ledger's date for a page whose content still matches, never before launch. */
  const dated = (path: string, print: string, fallback: string): string =>
    ledger ? newest([resolveLastmod(ledger, path, print, today)]) : fallback;
  const models = [...catalog.models].sort((a, b) => a.id.localeCompare(b.id));
  const pages = new Map<string, VideoModelPage>();
  for (const model of models) {
    const provider = providerOf(catalog, model);
    const from = fromPrice(model);
    const sized = resolutionsOf(model).filter((r) => r !== 'any');
    const span = sized.length > 1 ? ` at ${sized[0]} to ${sized[sized.length - 1]}` : '';
    const path = `${VIDEO_ROOT}${model.id}/`;
    const print = materialPrint(model);
    pages.set(model.id, {
      catalogRef: catalog,
      model,
      provider,
      path,
      print,
      lastmod: dated(path, print, lastmodOf(model)),
      title: clip(`${model.displayName} cost per second (${inBrackets(provider.name)})`, 70),
      description: fitDescription([
        `${model.displayName} costs from ${formatVideoPrice(from.usdPerSecond)} per second of video${span}, read from the ${provider.name} pricing page. Every resolution, an estimator and comparisons.`,
        `${model.displayName} costs from ${formatVideoPrice(from.usdPerSecond)} per second of video${span} on the ${provider.name} pricing page. Every resolution, an estimator and comparisons.`,
        `${model.displayName} costs from ${formatVideoPrice(from.usdPerSecond)} per second of video${span}, from ${provider.name}. Every resolution, an estimator and comparisons.`,
      ]),
      neighbours: nearest(model, models, ESTIMATOR_SLOTS - 1),
      comparisons: [],
    });
  }

  // Each current model against the two other-provider models priced nearest to
  // it: enough to answer "X or Y?" for every model without a page per pair.
  const pairs = new Map<string, VideoComparisonPage>();
  const addPair = (leftId: string, rightId: string): void => {
    const slug = comparisonSlug(leftId, rightId);
    if (pairs.has(slug)) return;
    const [aId, bId] = [leftId, rightId].sort();
    const a = pages.get(aId!)!;
    const b = pages.get(bId!)!;
    const path = `${VIDEO_COMPARE_ROOT}${slug}/`;
    const print = fingerprint({ a: a.print, b: b.print });
    pairs.set(slug, {
      a,
      b,
      slug,
      path,
      print,
      lastmod: dated(path, print, newest([a.lastmod, b.lastmod])),
      title: clip(`${a.model.displayName} vs ${b.model.displayName}: cost per second`, 70),
      description: fitDescription([
        `${a.model.displayName} (${inBrackets(a.provider.name)}) and ${b.model.displayName} (${inBrackets(b.provider.name)}) side by side: price per second of video at every resolution, and what a month of clips costs.`,
        `${a.model.displayName} (${inBrackets(a.provider.name)}) vs ${b.model.displayName} (${inBrackets(b.provider.name)}): price per second of video at every resolution, and what a month of clips costs.`,
        `${a.model.displayName} vs ${b.model.displayName}: price per second of video at every resolution, and what a month of clips costs.`,
      ]),
    });
  };
  for (const page of pages.values()) {
    if (!comparable(page.model)) continue;
    for (const other of nearest(page.model, models, 2)) addPair(page.model.id, other.id);
  }
  // A pair published once stays published while both its models are listed,
  // so its address never turns into a 404 because a nearer-priced model arrived.
  for (const pair of recordedPairs(ledger, VIDEO_COMPARE_ROOT)) {
    if (pages.has(pair.left) && pages.has(pair.right)) addPair(pair.left, pair.right);
  }
  const comparisons = [...pairs.values()].sort((x, y) => x.slug.localeCompare(y.slug));
  for (const pair of comparisons) {
    const label = `${pair.a.model.displayName} vs ${pair.b.model.displayName}`;
    pair.a.comparisons.push({ path: pair.path, label });
    pair.b.comparisons.push({ path: pair.path, label });
  }

  const modelPages = [...pages.values()];
  const providers = new Set(modelPages.map((p) => p.provider.id)).size;
  const indexPrint = fingerprint(modelPages.map((p) => [p.model.id, p.print]));
  const comparePrint = fingerprint(comparisons.map((p) => p.slug));
  return {
    catalog,
    index: {
      path: VIDEO_ROOT,
      print: indexPrint,
      lastmod: dated(VIDEO_ROOT, indexPrint, newest(modelPages.map((p) => p.lastmod))),
      title: 'AI video generation prices: cost per second, every model',
      description: clip(
        `What ${modelPages.length} AI video models from ${providers} providers cost per second of video, at every resolution, with and without sound, from each vendor's own pricing page.`,
        160,
      ),
    },
    compareIndex: {
      path: VIDEO_COMPARE_ROOT,
      print: comparePrint,
      lastmod: dated(VIDEO_COMPARE_ROOT, comparePrint, newest(comparisons.map((p) => p.lastmod))),
      title: 'Compare AI video models by cost per second',
      description: clip(
        `${comparisons.length} side-by-side price comparisons of AI video models: cost per second of video at every resolution and what a month of clips costs on each.`,
        160,
      ),
    },
    models: modelPages,
    comparisons,
  };
}

/** The video pages as the page ledger records them (scripts/check-pages.ts --fix). */
export function videoLedgerPages(set: VideoPageSet): LedgerPage[] {
  return [
    { path: set.index.path, fingerprint: set.index.print },
    { path: set.compareIndex.path, fingerprint: set.compareIndex.print },
    ...set.models.map((p) => ({ path: p.path, fingerprint: p.print })),
    ...set.comparisons.map((p) => ({
      path: p.path,
      fingerprint: p.print,
      leftSlug: p.a.model.id,
      rightSlug: p.b.model.id,
    })),
  ];
}

/** Every built video page's path, for the sitemap and the page checks. */
export function videoPagePaths(set: VideoPageSet): string[] {
  return [
    set.index.path,
    set.compareIndex.path,
    ...set.models.map((p) => p.path),
    ...set.comparisons.map((p) => p.path),
  ];
}

// ------------------------------------------------------------- shared bits

const RESOLUTION_WORDS: Record<string, string> = { any: 'Any resolution' };
const SOUND_WORDS: Record<string, string> = {
  on: 'With sound',
  off: 'Silent',
  any: 'Either',
};

function resolutionCell(price: VideoPrice): string {
  return escapeHtml(RESOLUTION_WORDS[price.resolution] ?? price.resolution);
}

function soundCell(model: VideoModel, price: VideoPrice): string {
  if (price.audio !== 'any') return escapeHtml(SOUND_WORDS[price.audio]!);
  if (model.generatesAudio === true) return 'Sound included';
  if (model.generatesAudio === false) return 'Silent';
  return 'Not priced apart';
}

function billingSentence(model: VideoModel, provider: VideoProvider): string {
  if (model.billing === 'per-second')
    return `${provider.name} charges a price per second of generated video.`;
  const stated = model.prices.every((p) => p.basis === 'vendor-stated');
  return stated
    ? `${provider.name} bills this model by the video tokens it produces and states the resulting price per second itself; those are the figures shown.`
    : `${provider.name} bills this model by the video tokens it produces. The per-second figures come from its own worked examples; each shows its working.`;
}

function statusNote(model: VideoModel, today: string): string {
  if (model.status === 'deprecated')
    return `<p class="note">${escapeHtml(retirementSentence(model.shutdownDate, today))}</p>`;
  if (model.status === 'preview')
    return '<p class="note">A preview model: its vendor may change or withdraw it.</p>';
  return '';
}

function promoNote(model: VideoModel, today: string): string {
  const notes: string[] = [];
  if (model.intro && introActive(model.intro, today)) {
    notes.push(
      `<p class="note">Introductory offer until ${escapeHtml(model.intro.until)}: ${Math.round((1 - model.intro.factor) * 100)}% off the standard prices shown below, which apply again afterwards.${model.intro.note ? ` ${escapeHtml(model.intro.note)}` : ''}</p>`,
    );
  }
  if (model.openPromo) {
    notes.push(
      `<p class="note">A promotion with no announced end date: ${escapeHtml(model.openPromo.note)}</p>`,
    );
  }
  if (model.note) notes.push(`<p class="note">${escapeHtml(model.note)}</p>`);
  if (model.provenance.needsReview) {
    notes.push(
      `<p class="note">Flagged for review: ${escapeHtml(model.provenance.reviewNote ?? 'sources disagree')} Check the vendor&rsquo;s own page before relying on it.</p>`,
    );
  }
  return notes.join('\n        ');
}

function priceTable(model: VideoModel): string {
  const rows = model.prices
    .map(
      (price) => `            <tr>
              <th scope="row">${resolutionCell(price)}</th>
              <td>${soundCell(model, price)}</td>
              <td class="num">${escapeHtml(formatVideoPrice(price.usdPerSecond))}</td>
              <td class="num">${escapeHtml(formatVideoPrice(price.usdPerSecond * EXAMPLE_SECONDS))}</td>
              <td class="muted small">${escapeHtml([price.label, price.working].filter(Boolean).join(' · '))}</td>
            </tr>`,
    )
    .join('\n');
  return `<div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per second of generated video, standard rate</caption>
            <thead><tr><th>Resolution</th><th>Sound</th><th class="num">Per second</th><th class="num">${EXAMPLE_SECONDS}-second clip</th><th>Notes</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`;
}

function sourceCard(model: VideoModel, provider: VideoProvider): string {
  return `<div class="card">
          <p>
            Read on ${escapeHtml(provider.name)}&rsquo;s own pricing page on <strong>${escapeHtml(model.provenance.lastVerified)}</strong>${
              model.provenance.lastChanged
                ? `; the prices last moved on <strong>${escapeHtml(model.provenance.lastChanged)}</strong>`
                : ''
            }. Never a reseller&rsquo;s price.
          </p>
          <p><a href="${escapeHtml(model.provenance.verifiedUrl)}" rel="nofollow noopener">${escapeHtml(provider.name)}&rsquo;s pricing page</a></p>
          <p class="muted">
            Prices are for the vendor&rsquo;s standard rate. Regional premiums, enterprise agreements and
            free quotas are not included. Vendors change prices without notice; this page is rebuilt every
            time the catalog changes.
          </p>
        </div>`;
}

function offerName(price: VideoPrice): string {
  const res = price.resolution === 'any' ? '' : ` at ${price.resolution}`;
  const sound = price.audio === 'on' ? ', with sound' : price.audio === 'off' ? ', silent' : '';
  return `One second of video${res}${sound}`;
}

function productOffers(ctx: RenderContext, page: VideoModelPage): unknown[] {
  return page.model.prices.map((price) => ({
    '@type': 'Offer',
    name: offerName(price),
    url: absolute(ctx, page.path),
    price: price.usdPerSecond,
    priceCurrency: 'USD',
    priceSpecification: {
      '@type': 'UnitPriceSpecification',
      price: price.usdPerSecond,
      priceCurrency: 'USD',
      referenceQuantity: {
        '@type': 'QuantitativeValue',
        value: 1,
        unitCode: 'SEC',
        unitText: 'second',
      },
    },
  }));
}

function productLd(ctx: RenderContext, page: VideoModelPage): unknown {
  return {
    '@type': 'Product',
    '@id': `${absolute(ctx, page.path)}#product`,
    name: page.model.displayName,
    description: page.description,
    category: 'AI video generation API',
    url: absolute(ctx, page.path),
    image: absolute(ctx, ctx.shareImages?.get(page.path)?.url ?? '/social-card.png?v=b75d1de1'),
    brand: { '@type': 'Brand', name: page.provider.name },
    offers: productOffers(ctx, page),
  };
}

// ------------------------------------------------------------- estimator

function optionList(values: readonly string[], selected: string, words: Record<string, string> = {}): string {
  return values
    .map(
      (value) =>
        `<option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(words[value] ?? value)}</option>`,
    )
    .join('');
}

function estimatorRows(models: readonly VideoModel[], input: EstimateInput, ctx: RenderContext): string {
  return estimateVideo(models, input)
    .map(
      (row) => `              <tr data-model="${escapeHtml(row.model.id)}">
                <td class="r-name"><a href="${escapeHtml(href(ctx, `${VIDEO_ROOT}${row.model.id}/`))}">${escapeHtml(row.model.displayName)}</a></td>
                <td class="num r-in r-second">${row.offered ? escapeHtml(formatVideoPrice(row.perSecond)) : '&mdash;'}</td>
                <td class="num r-out r-clip">${row.offered ? escapeHtml(formatVideoPrice(row.perClip)) : '&mdash;'}</td>
                <td class="num r-main r-month">${row.offered ? escapeHtml(formatVideoPrice(row.perMonth)) : '&mdash;'}</td>
                <td class="muted small r-note">${escapeHtml(row.notes.join('; '))}</td>
              </tr>`,
    )
    .join('\n');
}

const ESTIMATOR_SOUND_WORDS: Record<string, string> = {
  on: 'With sound',
  off: 'Silent',
};

/**
 * The estimator: clips a month × seconds × resolution × sound × input video,
 * on up to four models. Drawn with its default answer, so the figures are on
 * the page for a reader without scripts; the script reads `/data/video.json`
 * and redraws the table as the inputs change.
 */
export function videoEstimator(
  ctx: RenderContext,
  catalog: VideoCatalog,
  chosen: readonly VideoModel[],
  heading: string,
): string {
  const choices = catalog.models
    .filter(comparable)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const slots = Array.from({ length: ESTIMATOR_SLOTS }, (_, i) => chosen[i]?.id ?? '');
  const selects = modelMenus(
    've',
    choices.map((m) => ({
      id: m.id,
      label: `${m.displayName} (${inBrackets(providerOf(catalog, m).name)})`,
    })),
    slots,
  );
  const d = DEFAULT_ESTIMATE;
  return `<section id="estimate" class="card ve" data-catalog="${escapeHtml(href(ctx, '/data/video.json'))}">
          <h2>${escapeHtml(heading)}</h2>
          <div class="ve-inputs">
            <label class="ve-field">
              <span>Clips a month</span>
              <input ${PRIVATE_BOX_HTML} class="ve-clips" type="number" inputmode="numeric" min="0" step="10" value="${d.clipsPerMonth}" />
            </label>
            <label class="ve-field">
              <span>Seconds per clip</span>
              <input ${PRIVATE_BOX_HTML} class="ve-seconds" type="number" inputmode="numeric" min="1" max="600" step="1" value="${d.secondsPerClip}" />
            </label>
            <label class="ve-field">
              <span>Resolution</span>
              <select class="ve-resolution">${optionList(ESTIMATOR_RESOLUTIONS, d.resolution)}</select>
            </label>
            <label class="ve-field">
              <span>Sound</span>
              <select class="ve-sound">${optionList(ESTIMATOR_SOUND, d.sound, ESTIMATOR_SOUND_WORDS)}</select>
            </label>
            <label class="ve-field">
              <span>Input video, seconds per clip</span>
              <input ${PRIVATE_BOX_HTML} class="ve-input" type="number" inputmode="numeric" min="0" max="600" step="1" value="${d.inputSecondsPerClip}" />
            </label>
          </div>
          <div class="ve-models">
${selects}
          </div>
          <p class="ve-needs-js note">Changing the inputs needs JavaScript. The figures below are for ${d.clipsPerMonth.toLocaleString('en-US')} clips a month of ${d.secondsPerClip} seconds at ${d.resolution} with sound.</p>
          <div class="tablewrap" tabindex="0">
            <table class="rows ve-table">
              <caption class="unit cap">USD at each vendor&rsquo;s standard rate, cheapest first</caption>
              <thead><tr><th>Model</th><th class="num">Per second</th><th class="num">Per clip</th><th class="num">Per month</th><th>Notes</th></tr></thead>
              <tbody aria-live="polite">
${estimatorRows(chosen, d, ctx)}
              </tbody>
            </table>
          </div>
          <p class="muted small">A resolution or sound setting a vendor lists no price for is shown as such, never guessed. Input video is footage you send in to edit or extend.</p>
        </section>`;
}

/** The four models the index estimator opens on: each provider's dearest current model at 720p with sound. */
export function defaultEstimatorModels(catalog: VideoCatalog): VideoModel[] {
  const picked: VideoModel[] = [];
  const byPrice = catalog.models
    .filter(comparable)
    .filter((m) => lookupPrice(m, '720p', 'on'))
    .sort(
      (a, b) => headlinePrice(b).usdPerSecond - headlinePrice(a).usdPerSecond || a.id.localeCompare(b.id),
    );
  for (const model of byPrice) {
    if (picked.length === ESTIMATOR_SLOTS) break;
    if (!picked.some((p) => p.providerId === model.providerId)) picked.push(model);
  }
  return picked;
}

// --------------------------------------------------------------- pages

function indexFaq(set: VideoPageSet): Faq[] {
  const cheapest = [...set.models]
    .filter((p) => comparable(p.model) && lookupPrice(p.model, '720p', 'on'))
    .sort(
      (a, b) =>
        lookupPrice(a.model, '720p', 'on')!.price.usdPerSecond -
        lookupPrice(b.model, '720p', 'on')!.price.usdPerSecond,
    )[0];
  return [
    {
      question: 'How is AI video generation priced?',
      answer:
        'Most vendors charge per second of generated video, more for higher resolutions and often more with generated sound. Some bill by the video tokens a clip produces instead; for those this page shows the price per second the vendor states, or one worked out from its own examples with the working shown.',
    },
    ...(cheapest
      ? [
          {
            question: 'Which video model is cheapest?',
            answer: `At 720p with sound, ${cheapest.model.displayName} from ${cheapest.provider.name} is the cheapest listed here, at ${formatVideoPrice(lookupPrice(cheapest.model, '720p', 'on')!.price.usdPerSecond)} per second. The cheapest model is not always the right one: compare quality on your own prompts first.`,
          },
        ]
      : []),
    {
      question: `What does a ${EXAMPLE_SECONDS}-second clip cost?`,
      answer: `Multiply the price per second by ${EXAMPLE_SECONDS}. Every model page shows the ${EXAMPLE_SECONDS}-second figure beside each price, and the estimator works out a month of clips.`,
    },
    {
      question: 'Where do these prices come from?',
      answer:
        "Each price is read from the vendor's own pricing page, never from a reseller, and every model page names the page and the date it was last checked.",
    },
  ];
}

function pillFor(model: VideoModel): string {
  if (model.status === 'deprecated') return ' <span class="pill">retired</span>';
  if (model.editOnly) return ' <span class="pill">edit only</span>';
  if (model.status === 'preview') return ' <span class="pill">preview</span>';
  if (model.provenance.needsReview) return ' <span class="pill">review</span>';
  return '';
}

export function renderVideoIndex(set: VideoPageSet, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Video', path: null },
  ];
  const has720p = (model: VideoModel) =>
    lookupPrice(model, '720p', 'on') !== undefined || lookupPrice(model, '720p', 'off') !== undefined;
  const ordered = [...set.models].sort(
    (a, b) =>
      Number(comparable(b.model)) - Number(comparable(a.model)) ||
      // The caption promises 720p order: a model with no 720p price follows those that have one.
      Number(has720p(b.model)) - Number(has720p(a.model)) ||
      headlinePrice(a.model).usdPerSecond - headlinePrice(b.model).usdPerSecond ||
      a.model.id.localeCompare(b.model.id),
  );
  const rows = ordered
    .map((page) => {
      const withSound = lookupPrice(page.model, '720p', 'on');
      const silent = lookupPrice(page.model, '720p', 'off');
      const cellFor = (found: ReturnType<typeof lookupPrice>) =>
        found ? escapeHtml(formatVideoPrice(found.price.usdPerSecond)) : '<span class="muted">&mdash;</span>';
      const resolutions = resolutionsOf(page.model)
        .map((r) => (r === 'any' ? 'Any' : r))
        .join(', ');
      return `            <tr>
              <td class="r-name"><a href="${escapeHtml(href(ctx, page.path))}">${escapeHtml(page.model.displayName)}</a>${pillFor(page.model)}</td>
              <td class="r-sub">${escapeHtml(page.provider.name)}</td>
              <td class="num r-main r-sound">${cellFor(withSound)}</td>
              <td class="num r-in r-silent">${cellFor(silent)}</td>
              <td class="num r-out r-lowest">${escapeHtml(formatVideoPrice(fromPrice(page.model).usdPerSecond))}</td>
              <td class="r-note r-sizes">${escapeHtml(resolutions)}</td>
            </tr>`;
    })
    .join('\n');
  const faqs = indexFaq(set);
  const providers = new Set(set.models.map((p) => p.provider.id)).size;
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>AI video generation prices</h1>
        <p class="lede">
          What ${set.models.length} video models from ${providers} providers charge per second of video, read from
          each vendor&rsquo;s own pricing page. The two 720p columns are the like-for-like figures where a
          vendor offers them; &ldquo;from&rdquo; is the lowest price a model lists at any resolution.
        </p>
        <p class="actions"><a class="cta" href="#estimate">Estimate a month of video</a> <a href="${escapeHtml(href(ctx, VIDEO_COMPARE_ROOT))}">Compare two models</a></p>
        ${longList(
          `<div class="card tablewrap" tabindex="0">
          <table class="rows">
            <caption class="unit cap">USD per second of video, cheapest at 720p first</caption>
            <thead><tr><th>Model</th><th>Provider</th><th class="num">720p with sound</th><th class="num">720p silent</th><th class="num">From</th><th>Resolutions priced</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`,
          ordered.length,
          'video models',
        )}
        ${videoEstimator(ctx, set.catalog, defaultEstimatorModels(set.catalog), 'Estimate a month of video')}
        <h2>How video prices work</h2>
        <p>
          A price per second of generated video is the common case. Higher resolutions cost more, and many
          vendors charge more when the model also generates sound. A few bill by the video tokens a clip
          produces; for those, each model page shows the price per second the vendor states, or a figure
          worked out from its own examples with the working beside it. Prices for text models are in
          <a href="${escapeHtml(href(ctx, '/models/'))}">the text section</a> and image models in
          <a href="${escapeHtml(href(ctx, '/images/'))}">the image section</a>, kept apart because each is billed
          by a different unit. <a href="${escapeHtml(href(ctx, '/speech-to-text/'))}">Speech to text</a>,
          <a href="${escapeHtml(href(ctx, '/text-to-speech/'))}">text to speech</a> and
          <a href="${escapeHtml(href(ctx, '/reranking/'))}">re-ranking</a> have their own pages too.
        </p>
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'hub',
    path: set.index.path,
    title: set.index.title,
    description: set.index.description,
    graph: [
      breadcrumbLd(ctx, crumbs, set.index.path),
      {
        '@type': 'CollectionPage',
        name: 'AI video generation prices',
        url: absolute(ctx, set.index.path),
        description: set.index.description,
        dateModified: set.index.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: ordered.length,
          itemListElement: ordered.map((page, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: page.model.displayName,
            url: absolute(ctx, page.path),
          })),
        },
      },
      ...faqLd(faqs),
    ],
    scripts: ctx.videoEstimatorScript ? [ctx.videoEstimatorScript] : [],
    body,
  });
}

function modelFaq(page: VideoModelPage): Faq[] {
  const { model, provider } = page;
  const from = fromPrice(model);
  const at = from.resolution === 'any' ? '' : ` at ${from.resolution}`;
  const faqs: Faq[] = [
    {
      question: `How much does ${model.displayName} cost per second?`,
      answer: `From ${formatVideoPrice(from.usdPerSecond)} per second of video${at}, at ${provider.name}'s standard rate, so ${formatVideoPrice(from.usdPerSecond * EXAMPLE_SECONDS)} for a ${EXAMPLE_SECONDS}-second clip.${model.prices.length > 1 ? ' Other resolutions and sound settings cost more; every price is in the table on this page.' : ''}`,
    },
    {
      question: `How is ${model.displayName} billed?`,
      answer: billingSentence(model, provider),
    },
  ];
  if (model.generatesAudio !== undefined) {
    faqs.push({
      question: `Does ${model.displayName} make sound?`,
      answer: model.generatesAudio
        ? model.prices.some((p) => p.audio === 'off')
          ? `Yes, and ${provider.name} prices video with sound and silent video separately; both are in the table.`
          : 'Yes: it generates sound with the video, and the price includes it.'
        : 'No: it makes silent video.',
    });
  }
  if (model.maxSeconds !== undefined) {
    faqs.push({
      question: `How long can a ${model.displayName} clip be?`,
      answer: `Up to ${model.maxSeconds} seconds per clip, as ${provider.name}'s page states. Longer videos are made from several clips, each priced per second.`,
    });
  }
  return faqs;
}

function examplesGrid(model: VideoModel): string {
  const price = headlinePrice(model);
  const at = price.resolution === 'any' ? '' : ` at ${price.resolution}`;
  const sound = price.audio === 'on' ? ', with sound' : price.audio === 'off' ? ', silent' : '';
  return [10, 100, 1_000]
    .map(
      (clips) => `          <div class="card">
            <h3>${clips.toLocaleString('en-US')} clips a month</h3>
            <p class="big">${escapeHtml(formatVideoPrice(clips * EXAMPLE_SECONDS * price.usdPerSecond))}<span class="unit"> / month</span></p>
            <p class="unit">${EXAMPLE_SECONDS}-second clips${escapeHtml(at)}${escapeHtml(sound)}; ${escapeHtml(formatVideoPrice(clips * EXAMPLE_SECONDS * price.usdPerSecond * 12))} a year</p>
          </div>`,
    )
    .join('\n');
}

function inputVideoText(model: VideoModel): string | undefined {
  const input = model.inputVideo;
  if (!input) return undefined;
  if (input.usdPerSecond !== undefined)
    return `${formatVideoPrice(input.usdPerSecond)} per second of input video`;
  if (input.atOutputRate) return 'Billed per second at the same rate as the output';
  const parts = Object.entries(input.byResolution ?? {}).map(
    ([r, v]) => `${r === 'any' ? 'any resolution' : r}: ${formatVideoPrice(v)}`,
  );
  return `Per second of input video, by resolution: ${parts.join(', ')}`;
}

export function renderVideoModelPage(page: VideoModelPage, ctx: RenderContext): string {
  const today = ctx.generatedAt.slice(0, 10);
  const { model, provider } = page;
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Video', path: VIDEO_ROOT },
    { label: model.displayName, path: null },
  ];
  const faqs = modelFaq(page);
  const from = fromPrice(model);
  const extras: string[] = [];
  if (model.generatesAudio !== undefined)
    extras.push(
      `<tr><th scope="row">Sound</th><td>${model.generatesAudio ? 'Generates sound with the video' : 'Silent video only'}</td></tr>`,
    );
  if (model.maxSeconds !== undefined)
    extras.push(`<tr><th scope="row">Longest clip</th><td>${model.maxSeconds} seconds</td></tr>`);
  const inputText = inputVideoText(model);
  if (inputText) {
    extras.push(
      `<tr><th scope="row">Input video</th><td>${escapeHtml(inputText)}${model.inputVideo?.note ? ` &middot; ${escapeHtml(model.inputVideo.note)}` : ''}</td></tr>`,
    );
  }
  if (model.inputImageUsd !== undefined) {
    extras.push(
      `<tr><th scope="row">Input images</th><td>${model.inputImageUsd === 0 ? 'Free' : `${escapeHtml(formatVideoPrice(model.inputImageUsd))} each`}</td></tr>`,
    );
  }
  if (model.batchFactor !== undefined) {
    extras.push(
      `<tr><th scope="row">Batch</th><td>${Math.round((1 - model.batchFactor) * 100)}% off for non-interactive batch work</td></tr>`,
    );
  }
  extras.push(
    `<tr><th scope="row">Billing</th><td>${escapeHtml(billingSentence(model, provider))}</td></tr>`,
  );
  extras.push(
    `<tr><th scope="row">API model id</th><td><code>${escapeHtml(model.vendorModelId)}</code></td></tr>`,
  );
  if (model.aka) extras.push(`<tr><th scope="row">Also called</th><td>${escapeHtml(model.aka)}</td></tr>`);
  if (model.editOnly)
    extras.push(
      '<tr><th scope="row">Use</th><td>Edits an existing video; it does not make one from a prompt alone</td></tr>',
    );
  extras.push(
    `<tr><th scope="row">Status</th><td>${model.status === 'current' ? 'Current' : model.status === 'preview' ? 'Preview' : retirementStatus(model.shutdownDate, today)}</td></tr>`,
  );

  const estimatorModels = comparable(model) ? [model, ...page.neighbours] : page.neighbours;
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(model.displayName)} cost per second</h1>
        <p class="lede">
          ${escapeHtml(provider.name)} &middot; <code>${escapeHtml(model.vendorModelId)}</code> &middot;
          from ${escapeHtml(formatVideoPrice(from.usdPerSecond))} per second of video
        </p>
        ${statusNote(model, today)}
        ${promoNote(model, today)}
        <p class="muted small">Prices read on ${escapeHtml(provider.name)}&rsquo;s own page on <strong>${escapeHtml(model.provenance.lastVerified)}</strong>. <a href="#source">Source</a></p>

        <h2>What ${escapeHtml(model.displayName)} costs</h2>
        ${priceTable(model)}

        <h2>What that means in practice</h2>
        <div class="grid">
${examplesGrid(model)}
        </div>

        ${videoEstimator(ctx, page.catalogRef, estimatorModels, `Estimate ${model.displayName} against other models`)}

        ${
          page.comparisons.length > 0
            ? `<h2>Head to head</h2>
        <ul class="links">
${page.comparisons.map((link) => `          <li><a href="${escapeHtml(href(ctx, link.path))}">${escapeHtml(link.label)}</a></li>`).join('\n')}
        </ul>`
            : ''
        }

        <h2>Details</h2>
        <div class="card tablewrap" tabindex="0">
          <table><tbody>
            <tr><th scope="row">Provider</th><td>${ctx.providerPages?.has(provider.id) ? `<a href="${escapeHtml(href(ctx, `/providers/${provider.id}/`))}">${escapeHtml(provider.name)}</a>` : escapeHtml(provider.name)}</td></tr>
            ${extras.join('\n            ')}
          </tbody></table>
        </div>

        <h2 id="source">Where these numbers come from</h2>
        ${sourceCard(model, provider)}
        <p><a href="${escapeHtml(href(ctx, VIDEO_ROOT))}">Every video model&rsquo;s price</a></p>
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'video-model',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      ...faqLd(faqs),
      {
        '@type': 'WebPage',
        url: absolute(ctx, page.path),
        name: page.title,
        dateModified: page.lastmod,
        mainEntity: { '@id': `${absolute(ctx, page.path)}#product` },
      },
      productLd(ctx, page),
    ],
    scripts: ctx.videoEstimatorScript ? [ctx.videoEstimatorScript] : [],
    body,
  });
}

export function renderVideoCompareIndex(set: VideoPageSet, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Video', path: VIDEO_ROOT },
    { label: 'Compare', path: null },
  ];
  const rows = set.comparisons
    .map((pair) => {
      const a = headlinePrice(pair.a.model);
      const b = headlinePrice(pair.b.model);
      return `            <tr>
              <td><a href="${escapeHtml(href(ctx, pair.path))}">${escapeHtml(pair.a.model.displayName)} vs ${escapeHtml(pair.b.model.displayName)}</a></td>
              <td class="num">${escapeHtml(formatVideoPrice(a.usdPerSecond))}</td>
              <td class="num">${escapeHtml(formatVideoPrice(b.usdPerSecond))}</td>
            </tr>`;
    })
    .join('\n');
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>Compare AI video models by price</h1>
        <p class="lede">
          Each current video model set against the two models from other providers priced nearest to it.
          The figures are each model&rsquo;s price per second at 720p, with sound where offered.
        </p>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per second of video</caption>
            <thead><tr><th>Comparison</th><th class="num">First</th><th class="num">Second</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        <p><a href="${escapeHtml(href(ctx, `${VIDEO_ROOT}#estimate`))}">Compare up to four models on your own workload</a></p>
      </main>`;
  return layout(ctx, {
    pageType: 'hub',
    path: set.compareIndex.path,
    title: set.compareIndex.title,
    description: set.compareIndex.description,
    graph: [
      breadcrumbLd(ctx, crumbs, set.compareIndex.path),
      {
        '@type': 'CollectionPage',
        name: 'Compare AI video models by price',
        url: absolute(ctx, set.compareIndex.path),
        description: set.compareIndex.description,
        dateModified: set.compareIndex.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: set.comparisons.length,
          itemListElement: set.comparisons.map((pair, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: `${pair.a.model.displayName} vs ${pair.b.model.displayName}`,
            url: absolute(ctx, pair.path),
          })),
        },
      },
    ],
    body,
  });
}

export function videoVerdict(pair: VideoComparisonPage): string {
  const a = headlinePrice(pair.a.model);
  const b = headlinePrice(pair.b.model);
  const like = a.resolution === b.resolution && a.audio === b.audio;
  const basis = like ? '' : ' (at the nearest prices each lists, which are not quite like for like)';
  if (a.usdPerSecond === b.usdPerSecond) {
    return `${pair.a.model.displayName} and ${pair.b.model.displayName} cost the same, ${formatVideoPrice(a.usdPerSecond)} per second of video${basis}.`;
  }
  const [cheap, dear, cp, dp] =
    a.usdPerSecond < b.usdPerSecond
      ? [pair.a.model, pair.b.model, a.usdPerSecond, b.usdPerSecond]
      : [pair.b.model, pair.a.model, b.usdPerSecond, a.usdPerSecond];
  const pct = Math.round((1 - cp / dp) * 100);
  return `${cheap.displayName} costs ${formatVideoPrice(cp)} per second against ${formatVideoPrice(dp)} for ${dear.displayName}${basis}: ${pct}% less, or ${formatVideoPrice((dp - cp) * 100 * EXAMPLE_SECONDS)} saved on 100 clips of ${EXAMPLE_SECONDS} seconds.`;
}

/** The box a comparison opens with: who is cheaper, then whether that holds at every setting. */
export function videoHeadline(pair: VideoComparisonPage): string {
  const resolutions = [...new Set([...resolutionsOf(pair.a.model), ...resolutionsOf(pair.b.model)])]
    .filter((r) => r !== 'any')
    .sort((x, y) => RESOLUTION_ORDER.indexOf(x) - RESOLUTION_ORDER.indexOf(y));
  const options = resolutions.flatMap((resolution) =>
    (['on', 'off'] as const).map((sound) => ({
      label: `${RESOLUTION_WORDS[resolution] ?? resolution} ${sound === 'on' ? 'with sound' : 'silent'}`,
      prices: [
        lookupPrice(pair.a.model, resolution, sound)?.price.usdPerSecond,
        lookupPrice(pair.b.model, resolution, sound)?.price.usdPerSecond,
      ] as [number | undefined, number | undefined],
    })),
  );
  return `${videoVerdict(pair)} ${acrossOptions({
    names: [pair.a.model.displayName, pair.b.model.displayName],
    lead: Math.sign(headlinePrice(pair.a.model).usdPerSecond - headlinePrice(pair.b.model).usdPerSecond),
    options,
    kind: ['setting', 'settings'],
    format: formatVideoPrice,
  })}`;
}

function compareFaq(pair: VideoComparisonPage): Faq[] {
  return [
    {
      question: `Which is cheaper, ${pair.a.model.displayName} or ${pair.b.model.displayName}?`,
      answer: videoVerdict(pair),
    },
    {
      question: 'Is the cheaper model the better choice?',
      answer:
        'Not necessarily. Video models differ in motion, consistency, sound and how closely they follow a prompt. Try both on your own prompts before choosing on price alone.',
    },
  ];
}

export function renderVideoComparisonPage(pair: VideoComparisonPage, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Video', path: VIDEO_ROOT },
    { label: 'Compare', path: VIDEO_COMPARE_ROOT },
    {
      label: `${pair.a.model.displayName} vs ${pair.b.model.displayName}`,
      path: null,
    },
  ];
  const resolutions = [...new Set([...resolutionsOf(pair.a.model), ...resolutionsOf(pair.b.model)])]
    .filter((r) => r !== 'any')
    .sort((x, y) => RESOLUTION_ORDER.indexOf(x) - RESOLUTION_ORDER.indexOf(y));
  const cell = (model: VideoModel, resolution: VideoResolution, sound: 'on' | 'off') => {
    const found = lookupPrice(model, resolution, sound);
    return found
      ? escapeHtml(formatVideoPrice(found.price.usdPerSecond))
      : '<span class="muted">not listed</span>';
  };
  const rows = (resolutions.length > 0 ? resolutions : (['any'] as const))
    .flatMap((resolution) =>
      (['on', 'off'] as const).map(
        (sound) => `            <tr>
              <th scope="row">${escapeHtml(RESOLUTION_WORDS[resolution] ?? resolution)}, ${sound === 'on' ? 'with sound' : 'silent'}</th>
              <td class="num">${cell(pair.a.model, resolution, sound)}</td>
              <td class="num">${cell(pair.b.model, resolution, sound)}</td>
            </tr>`,
      ),
    )
    .join('\n');
  const faqs = compareFaq(pair);
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(pair.a.model.displayName)} vs ${escapeHtml(pair.b.model.displayName)}</h1>
        ${verdictCard(videoHeadline(pair))}
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per second of video at each vendor&rsquo;s standard rate</caption>
            <thead><tr><th>Resolution</th><th class="num"><a href="${escapeHtml(href(ctx, pair.a.path))}">${escapeHtml(pair.a.model.displayName)}</a></th><th class="num"><a href="${escapeHtml(href(ctx, pair.b.path))}">${escapeHtml(pair.b.model.displayName)}</a></th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        ${videoEstimator(ctx, pair.a.catalogRef, [pair.a.model, pair.b.model], 'Price your own month of video')}
        <h2>Where these numbers come from</h2>
        <p>
          ${escapeHtml(pair.a.model.displayName)}: <a href="${escapeHtml(pair.a.model.provenance.verifiedUrl)}" rel="nofollow noopener">${escapeHtml(pair.a.provider.name)}&rsquo;s pricing page</a>, read ${escapeHtml(pair.a.model.provenance.lastVerified)}.
          ${escapeHtml(pair.b.model.displayName)}: <a href="${escapeHtml(pair.b.model.provenance.verifiedUrl)}" rel="nofollow noopener">${escapeHtml(pair.b.provider.name)}&rsquo;s pricing page</a>, read ${escapeHtml(pair.b.model.provenance.lastVerified)}.
        </p>
${faqSection(faqs)}      </main>`;
  return layout(ctx, {
    pageType: 'video-comparison',
    path: pair.path,
    title: pair.title,
    description: pair.description,
    graph: [
      breadcrumbLd(ctx, crumbs, pair.path),
      {
        '@type': 'WebPage',
        url: absolute(ctx, pair.path),
        name: pair.title,
        dateModified: pair.lastmod,
        about: [
          { '@id': `${absolute(ctx, pair.a.path)}#product` },
          { '@id': `${absolute(ctx, pair.b.path)}#product` },
        ],
      },
      ...faqLd(faqs),
    ],
    scripts: ctx.videoEstimatorScript ? [ctx.videoEstimatorScript] : [],
    body,
  });
}

/** A provider page's video models, as rows: name, path and "from" price per second. */
export function videoByProvider(
  set: VideoPageSet,
): Map<string, { name: string; path: string; from: string; status: string }[]> {
  const map = new Map<string, { name: string; path: string; from: string; status: string }[]>();
  for (const page of [...set.models].sort(
    (a, b) => headlinePrice(a.model).usdPerSecond - headlinePrice(b.model).usdPerSecond,
  )) {
    const list = map.get(page.provider.id) ?? [];
    list.push({
      name: page.model.displayName,
      path: page.path,
      from: formatVideoPrice(fromPrice(page.model).usdPerSecond),
      status: page.model.status,
    });
    map.set(page.provider.id, list);
  }
  return map;
}
