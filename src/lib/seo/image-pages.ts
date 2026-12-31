/**
 * The image section's pages: `/images/` (every image model and the estimator),
 * `/images/<id>/` (one model), `/images/compare/` and `/images/compare/<a>-vs-<b>/`.
 *
 * Built from `public/data/images.json` alone, never from the text catalog: an
 * image model is priced per picture, a text model per token, and the two never
 * share a table, a ranking or a "cheaper" suggestion (see
 * src/lib/images/no-mixing.test.ts). The one place they meet is a provider's
 * page, which lists that provider's image models in a table of their own.
 *
 * Like every generated page, each is complete without JavaScript: the
 * estimator's default figures are drawn here, and `src/chrome/image-estimator.ts`
 * only recomputes them as a visitor changes the inputs.
 */
import { PRIVATE_BOX_HTML } from '../analytics/private-box';
import {
  ESTIMATOR_QUALITIES,
  ESTIMATOR_SIZES,
  estimateImages,
  formatImagePrice,
  fromPrice,
  headlinePrice,
  lookupPrice,
  sizesOf,
  type EstimateInput,
  type EstimatorQuality,
} from '../images/estimate';
import type { ImageCatalog, ImageModel, ImagePrice, ImageProvider, ImageSize } from '../images/types';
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
  IMAGES_ROOT,
  layout,
  type Crumb,
  type RenderContext,
} from './render';

/** The day the image section was published: the earliest any page's `lastmod` can be. */
export const IMAGES_LAUNCHED = '2026-12-19';
export const IMAGE_COMPARE_ROOT = `${IMAGES_ROOT}compare/`;
/** How many models the estimator sets side by side. */
export const ESTIMATOR_SLOTS = 4;
/** What the estimator opens on: a workload every model can be priced for. */
export const DEFAULT_ESTIMATE: EstimateInput = {
  imagesPerMonth: 1000,
  size: '1K',
  quality: 'standard',
  inputImagesPerImage: 0,
};

export interface ImageModelPage {
  /** The whole image catalog, for this page's estimator. */
  catalogRef: ImageCatalog;
  model: ImageModel;
  provider: ImageProvider;
  path: string;
  /** Fingerprint of the page's material content, for the page ledger. */
  print: string;
  lastmod: string;
  title: string;
  description: string;
  /** Other image models priced nearest at 1K, for the estimator and "compare with". */
  neighbours: ImageModel[];
  comparisons: { path: string; label: string }[];
}

export interface ImageComparisonPage {
  a: ImageModelPage;
  b: ImageModelPage;
  slug: string;
  path: string;
  print: string;
  lastmod: string;
  title: string;
  description: string;
}

export interface ImagePageSet {
  catalog: ImageCatalog;
  index: { path: string; print: string; lastmod: string; title: string; description: string };
  compareIndex: { path: string; print: string; lastmod: string; title: string; description: string };
  models: ImageModelPage[];
  comparisons: ImageComparisonPage[];
}

function providerOf(catalog: ImageCatalog, model: ImageModel): ImageProvider {
  const provider = catalog.providers.find((p) => p.id === model.providerId);
  if (!provider) throw new Error(`image model ${model.id} names unknown provider ${model.providerId}`);
  return provider;
}

function lastmodOf(model: ImageModel): string {
  const changed = model.provenance.lastChanged;
  return changed && changed > IMAGES_LAUNCHED ? changed : IMAGES_LAUNCHED;
}

/**
 * What a reader came to an image page for: the model's name, provider, status
 * and every price, without the dates the daily check moves. The page ledger
 * (src/lib/seo/ledger.ts) re-dates a page only when this changes.
 */
function materialPrint(model: ImageModel): string {
  return fingerprint(
    JSON.parse(
      JSON.stringify(model, (key, value: unknown) =>
        key === 'lastVerified' || key === 'lastChecked' || key === 'releaseDate' ? undefined : value,
      ),
    ),
  );
}

function newest(dates: readonly string[]): string {
  return dates.reduce((a, b) => (b > a ? b : a), IMAGES_LAUNCHED);
}

/** Models a reader can still choose: not retired, and able to make a picture from a prompt. */
function comparable(model: ImageModel): boolean {
  return model.status !== 'deprecated' && !model.editOnly;
}

/** The `count` other-provider models priced nearest to `model` at its headline figure. */
function nearest(model: ImageModel, pool: readonly ImageModel[], count: number): ImageModel[] {
  const own = headlinePrice(model).usd;
  return pool
    .filter((other) => other.id !== model.id && other.providerId !== model.providerId && comparable(other))
    .sort(
      (x, y) =>
        Math.abs(headlinePrice(x).usd - own) - Math.abs(headlinePrice(y).usd - own) ||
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

export interface BuildImagePagesOptions {
  /**
   * The page ledger (data/published-pages.json). With it, every page's
   * `lastmod` is the date its content last changed, and a comparison that has
   * ever been published keeps being built while both its models are listed.
   */
  ledger?: PageLedger;
}

export function buildImagePages(catalog: ImageCatalog, options: BuildImagePagesOptions = {}): ImagePageSet {
  const { ledger } = options;
  const today = newest([catalog.generatedAt.slice(0, 10)]);
  /** The ledger's date for a page whose content still matches, never before launch. */
  const dated = (path: string, print: string, fallback: string): string =>
    ledger ? newest([resolveLastmod(ledger, path, print, today)]) : fallback;
  const models = [...catalog.models].sort((a, b) => a.id.localeCompare(b.id));
  const pages = new Map<string, ImageModelPage>();
  for (const model of models) {
    const provider = providerOf(catalog, model);
    const from = fromPrice(model);
    const sized = sizesOf(model).filter((s) => s !== 'any');
    const span = sized.length > 1 ? ` at ${sized[0]} to ${sized[sized.length - 1]}` : '';
    const path = `${IMAGES_ROOT}${model.id}/`;
    const print = materialPrint(model);
    pages.set(model.id, {
      catalogRef: catalog,
      model,
      provider,
      path,
      print,
      lastmod: dated(path, print, lastmodOf(model)),
      title: clip(`${model.displayName} price per image (${inBrackets(provider.name)})`, 70),
      description: fitDescription([
        `${model.displayName} costs from ${formatImagePrice(from.usd)} per image${span}, read from the ${provider.name} pricing page. Every size and quality, an estimator and comparisons.`,
        `${model.displayName} costs from ${formatImagePrice(from.usd)} per image${span} on the ${provider.name} pricing page. Every size and quality, an estimator and comparisons.`,
        `${model.displayName} costs from ${formatImagePrice(from.usd)} per image${span}, from ${provider.name}. Every size and quality, an estimator and comparisons.`,
      ]),
      neighbours: nearest(model, models, ESTIMATOR_SLOTS - 1),
      comparisons: [],
    });
  }

  // Each current model against the two other-provider models priced nearest to
  // it: enough to answer "X or Y?" for every model without a page per pair.
  const pairs = new Map<string, ImageComparisonPage>();
  const addPair = (leftId: string, rightId: string): void => {
    const slug = comparisonSlug(leftId, rightId);
    if (pairs.has(slug)) return;
    const [aId, bId] = [leftId, rightId].sort();
    const a = pages.get(aId!)!;
    const b = pages.get(bId!)!;
    const path = `${IMAGE_COMPARE_ROOT}${slug}/`;
    const print = fingerprint({ a: a.print, b: b.print });
    pairs.set(slug, {
      a,
      b,
      slug,
      path,
      print,
      lastmod: dated(path, print, newest([a.lastmod, b.lastmod])),
      title: clip(`${a.model.displayName} vs ${b.model.displayName}: price per image`, 70),
      description: fitDescription([
        `${a.model.displayName} (${inBrackets(a.provider.name)}) and ${b.model.displayName} (${inBrackets(b.provider.name)}) side by side: price per image at every size, and what 1,000 images a month cost on each.`,
        `${a.model.displayName} (${inBrackets(a.provider.name)}) vs ${b.model.displayName} (${inBrackets(b.provider.name)}): price per image at every size, and what 1,000 images a month cost on each.`,
        `${a.model.displayName} vs ${b.model.displayName}: price per image at every size, and what 1,000 images a month cost on each.`,
      ]),
    });
  };
  for (const page of pages.values()) {
    if (!comparable(page.model)) continue;
    for (const other of nearest(page.model, models, 2)) addPair(page.model.id, other.id);
  }
  // A pair published once stays published while both its models are listed,
  // so its address never turns into a 404 because a nearer-priced model arrived.
  for (const pair of recordedPairs(ledger, IMAGE_COMPARE_ROOT)) {
    if (pages.has(pair.left) && pages.has(pair.right)) addPair(pair.left, pair.right);
  }
  const comparisons = [...pairs.values()].sort((x, y) => x.slug.localeCompare(y.slug));
  for (const pair of comparisons) {
    pair.a.comparisons.push({
      path: pair.path,
      label: `${pair.a.model.displayName} vs ${pair.b.model.displayName}`,
    });
    pair.b.comparisons.push({
      path: pair.path,
      label: `${pair.a.model.displayName} vs ${pair.b.model.displayName}`,
    });
  }

  const modelPages = [...pages.values()];
  const providers = new Set(modelPages.map((p) => p.provider.id)).size;
  const indexPrint = fingerprint(modelPages.map((p) => [p.model.id, p.print]));
  const comparePrint = fingerprint(comparisons.map((p) => p.slug));
  return {
    catalog,
    index: {
      path: IMAGES_ROOT,
      print: indexPrint,
      lastmod: dated(IMAGES_ROOT, indexPrint, newest(modelPages.map((p) => p.lastmod))),
      title: 'AI image generation prices: cost per image, every model',
      description: clip(
        `What ${modelPages.length} AI image models from ${providers} providers cost per image, at every size and quality, from each vendor's own pricing page. Estimate a month of images.`,
        160,
      ),
    },
    compareIndex: {
      path: IMAGE_COMPARE_ROOT,
      print: comparePrint,
      lastmod: dated(IMAGE_COMPARE_ROOT, comparePrint, newest(comparisons.map((p) => p.lastmod))),
      title: 'Compare AI image models by price per image',
      description: clip(
        `${comparisons.length} side-by-side price comparisons of AI image models: cost per image at every size and what a month of images costs on each.`,
        160,
      ),
    },
    models: modelPages,
    comparisons,
  };
}

/** The image pages as the page ledger records them (scripts/check-pages.ts --fix). */
export function imageLedgerPages(set: ImagePageSet): LedgerPage[] {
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

/** Every built image page's path, for the sitemap and the page checks. */
export function imagePagePaths(set: ImagePageSet): string[] {
  return [
    set.index.path,
    set.compareIndex.path,
    ...set.models.map((p) => p.path),
    ...set.comparisons.map((p) => p.path),
  ];
}

// ------------------------------------------------------------- shared bits

const SIZE_WORDS: Record<string, string> = { any: 'Any size' };
const QUALITY_WORDS: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  standard: 'Standard',
  high: 'High',
};

function sizeCell(price: ImagePrice): string {
  return escapeHtml(SIZE_WORDS[price.size] ?? price.size);
}

function billingSentence(model: ImageModel, provider: ImageProvider): string {
  if (model.billing === 'per-image') return `${provider.name} charges a flat price per image.`;
  const stated = model.prices.every((p) => p.basis === 'vendor-stated');
  return stated
    ? `${provider.name} bills this model by the image tokens it produces and states the resulting price per image itself; those are the figures shown.`
    : `${provider.name} bills this model by the image tokens it produces. The per-image figures are calculated from its published rates and token counts; each shows its working.`;
}

function statusNote(model: ImageModel, today: string): string {
  if (model.status === 'deprecated')
    return `<p class="note">${escapeHtml(retirementSentence(model.shutdownDate, today))}</p>`;
  if (model.status === 'preview')
    return '<p class="note">A preview model: its vendor may change or withdraw it.</p>';
  return '';
}

function promoNote(model: ImageModel, today: string): string {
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
  if (model.provenance.needsReview) {
    notes.push(
      `<p class="note">Flagged for review: ${escapeHtml(model.provenance.reviewNote ?? 'sources disagree')}. Check the vendor's own page before relying on it.</p>`,
    );
  }
  return notes.join('\n        ');
}

function priceTable(model: ImageModel): string {
  const rows = model.prices
    .map(
      (price) => `            <tr>
              <th scope="row">${sizeCell(price)}</th>
              <td>${escapeHtml(QUALITY_WORDS[price.quality] ?? price.quality)}</td>
              <td class="num">${escapeHtml(formatImagePrice(price.usd))}</td>
              <td class="muted small">${escapeHtml([price.label, price.working].filter(Boolean).join(' · '))}</td>
            </tr>`,
    )
    .join('\n');
  return `<div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per generated image, standard tier</caption>
            <thead><tr><th>Size</th><th>Quality</th><th class="num">Per image</th><th>Notes</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`;
}

function sourceCard(model: ImageModel, provider: ImageProvider): string {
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
            Prices are for the vendor&rsquo;s standard tier. Regional premiums, enterprise agreements and
            free quotas are not included. Vendors change prices without notice; this page is rebuilt every
            time the catalog changes.
          </p>
        </div>`;
}

function productOffers(ctx: RenderContext, page: ImageModelPage): unknown[] {
  return page.model.prices.map((price) => {
    const name = `${price.size === 'any' ? 'One image' : `One ${price.size} image`}${price.quality === 'standard' ? '' : `, ${price.quality} quality`}`;
    return {
      '@type': 'Offer',
      name,
      url: absolute(ctx, page.path),
      price: price.usd,
      priceCurrency: 'USD',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: price.usd,
        priceCurrency: 'USD',
        referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'C62', unitText: 'image' },
      },
    };
  });
}

function productLd(ctx: RenderContext, page: ImageModelPage): unknown {
  return {
    '@type': 'Product',
    '@id': `${absolute(ctx, page.path)}#product`,
    name: page.model.displayName,
    description: page.description,
    category: 'AI image generation API',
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

function estimatorRows(models: readonly ImageModel[], input: EstimateInput, ctx: RenderContext): string {
  return estimateImages(models, input)
    .map(
      (row) => `              <tr data-model="${escapeHtml(row.model.id)}">
                <td class="r-name"><a href="${escapeHtml(href(ctx, `${IMAGES_ROOT}${row.model.id}/`))}">${escapeHtml(row.model.displayName)}</a></td>
                <td class="num r-in r-each">${row.offered ? escapeHtml(formatImagePrice(row.perImage + row.inputPerImage)) : '&mdash;'}</td>
                <td class="num r-main r-month">${row.offered ? escapeHtml(formatImagePrice(row.perMonth)) : '&mdash;'}</td>
                <td class="num r-out r-year">${row.offered ? escapeHtml(formatImagePrice(row.perYear)) : '&mdash;'}</td>
                <td class="muted small r-note">${escapeHtml(row.notes.join('; '))}</td>
              </tr>`,
    )
    .join('\n');
}

/**
 * The estimator: images a month × size × quality × input images, on up to four
 * models. Drawn with its default answer, so the figures are on the page for a
 * reader without scripts; the script reads `/data/images.json` and redraws the
 * table as the inputs change.
 */
export function imageEstimator(
  ctx: RenderContext,
  catalog: ImageCatalog,
  chosen: readonly ImageModel[],
  heading: string,
): string {
  const choices = catalog.models
    .filter(comparable)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const slots = Array.from({ length: ESTIMATOR_SLOTS }, (_, i) => chosen[i]?.id ?? '');
  const selects = modelMenus(
    'ie',
    choices.map((m) => ({
      id: m.id,
      label: `${m.displayName} (${inBrackets(providerOf(catalog, m).name)})`,
    })),
    slots,
  );
  return `<section id="estimate" class="card ie" data-catalog="${escapeHtml(href(ctx, '/data/images.json'))}">
          <h2>${escapeHtml(heading)}</h2>
          <div class="ie-inputs">
            <label class="ie-field">
              <span>Images a month</span>
              <input ${PRIVATE_BOX_HTML} class="ie-count" type="number" inputmode="numeric" min="0" step="100" value="${DEFAULT_ESTIMATE.imagesPerMonth}" />
            </label>
            <label class="ie-field">
              <span>Size</span>
              <select class="ie-size">${optionList(ESTIMATOR_SIZES, DEFAULT_ESTIMATE.size)}</select>
            </label>
            <label class="ie-field">
              <span>Quality</span>
              <select class="ie-quality">${optionList(ESTIMATOR_QUALITIES, DEFAULT_ESTIMATE.quality, QUALITY_WORDS)}</select>
            </label>
            <label class="ie-field">
              <span>Input images per image</span>
              <input ${PRIVATE_BOX_HTML} class="ie-refs" type="number" inputmode="numeric" min="0" max="16" step="1" value="${DEFAULT_ESTIMATE.inputImagesPerImage}" />
            </label>
          </div>
          <div class="ie-models">
${selects}
          </div>
          <p class="ie-needs-js note">Changing the inputs needs JavaScript. The figures below are for ${DEFAULT_ESTIMATE.imagesPerMonth.toLocaleString('en-US')} standard-quality ${DEFAULT_ESTIMATE.size} images a month.</p>
          <div class="tablewrap" tabindex="0">
            <table class="rows ie-table">
              <caption class="unit cap">USD at each vendor&rsquo;s standard rate, cheapest first</caption>
              <thead><tr><th>Model</th><th class="num">Per image</th><th class="num">Per month</th><th class="num">Per year</th><th>Notes</th></tr></thead>
              <tbody aria-live="polite">
${estimatorRows(chosen, DEFAULT_ESTIMATE, ctx)}
              </tbody>
            </table>
          </div>
          <p class="muted small">Quality is matched to each vendor&rsquo;s own tiers: Low takes its cheapest, High its dearest. A size a vendor lists no price for is shown as such, never guessed.</p>
        </section>`;
}

/** The four models the index estimator opens on: one per provider, cheapest-at-1K first. */
export function defaultEstimatorModels(catalog: ImageCatalog): ImageModel[] {
  const picked: ImageModel[] = [];
  const byPrice = catalog.models
    .filter(comparable)
    .filter((m) => lookupPrice(m, '1K', 'standard'))
    .sort((a, b) => headlinePrice(b).usd - headlinePrice(a).usd || a.id.localeCompare(b.id));
  // Each provider's flagship (its dearest current model at 1K), so the default
  // compares like with like rather than four budget models.
  for (const model of byPrice) {
    if (picked.length === ESTIMATOR_SLOTS) break;
    if (!picked.some((p) => p.providerId === model.providerId)) picked.push(model);
  }
  return picked;
}

// --------------------------------------------------------------- pages

function indexFaq(set: ImagePageSet): Faq[] {
  const cheapest = [...set.models]
    .filter((p) => comparable(p.model) && lookupPrice(p.model, '1K', 'standard'))
    .sort((a, b) => headlinePrice(a.model).usd - headlinePrice(b.model).usd)[0];
  return [
    {
      question: 'How is AI image generation priced?',
      answer:
        'Most vendors charge a flat price per generated image, often higher for larger sizes or higher quality. Some bill by the image tokens a picture produces instead; for those this page shows the price per image the vendor itself states, or one calculated from its rates with the working shown.',
    },
    ...(cheapest
      ? [
          {
            question: 'Which image model is cheapest?',
            answer: `At 1K and standard quality, ${cheapest.model.displayName} from ${cheapest.provider.name} is the cheapest listed here, at ${formatImagePrice(headlinePrice(cheapest.model).usd)} per image. The cheapest model is not always the right one: compare quality on your own prompts first.`,
          },
        ]
      : []),
    {
      question: 'Where do these prices come from?',
      answer:
        "Each price is read from the vendor's own pricing page, never from a reseller, and every model page names the page and the date it was last checked.",
    },
  ];
}

export function renderImagesIndex(set: ImagePageSet, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Images', path: null },
  ];
  const ordered = [...set.models].sort(
    (a, b) =>
      Number(comparable(b.model)) - Number(comparable(a.model)) ||
      headlinePrice(a.model).usd - headlinePrice(b.model).usd ||
      a.model.id.localeCompare(b.model.id),
  );
  const rows = ordered
    .map((page) => {
      const at1k = lookupPrice(page.model, '1K', 'standard');
      const sizes = sizesOf(page.model)
        .map((s) => SIZE_WORDS[s] ?? s)
        .join(', ');
      const pill =
        page.model.status === 'deprecated'
          ? ' <span class="pill">retired</span>'
          : page.model.editOnly
            ? ' <span class="pill">edit only</span>'
            : page.model.status === 'preview'
              ? ' <span class="pill">preview</span>'
              : '';
      return `            <tr>
              <td class="r-name"><a href="${escapeHtml(href(ctx, page.path))}">${escapeHtml(page.model.displayName)}</a>${pill}</td>
              <td class="r-sub">${escapeHtml(page.provider.name)}</td>
              <td class="num r-main r-1k">${at1k ? escapeHtml(formatImagePrice(at1k.price.usd)) : '<span class="muted">&mdash;</span>'}</td>
              <td class="num r-in r-from">${escapeHtml(formatImagePrice(fromPrice(page.model).usd))}</td>
              <td class="r-note r-sizes">${escapeHtml(sizes)}</td>
            </tr>`;
    })
    .join('\n');
  const faqs = indexFaq(set);
  const providers = new Set(set.models.map((p) => p.provider.id)).size;
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>AI image generation prices</h1>
        <p class="lede">
          What ${set.models.length} image models from ${providers} providers charge per image, read from each
          vendor&rsquo;s own pricing page. Prices are per generated image; the &ldquo;1K standard&rdquo; column
          is the like-for-like figure where a vendor offers it.
        </p>
        <p class="actions"><a class="cta" href="#estimate">Estimate a month of images</a> <a href="${escapeHtml(href(ctx, IMAGE_COMPARE_ROOT))}">Compare two models</a></p>
        ${longList(
          `<div class="card tablewrap" tabindex="0">
          <table class="rows">
            <caption class="unit cap">USD per image, cheapest at 1K first</caption>
            <thead><tr><th>Model</th><th>Provider</th><th class="num">1K standard</th><th class="num">From</th><th>Sizes priced</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`,
          ordered.length,
          'image models',
        )}
        ${imageEstimator(ctx, set.catalog, defaultEstimatorModels(set.catalog), 'Estimate a month of images')}
        <h2>How image prices work</h2>
        <p>
          A flat price per image is the common case, and larger sizes or higher quality cost more. Some
          vendors bill by the image tokens a picture produces; for those, each model page shows the price
          per image the vendor states, or a figure calculated from its published rates with the working
          beside it. Prices for text models are in <a href="${escapeHtml(href(ctx, '/models/'))}">the text section</a>,
          kept apart because they are billed by a different unit. <a href="${escapeHtml(href(ctx, '/speech-to-text/'))}">Speech to text</a>,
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
        name: 'AI image generation prices',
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
    scripts: ctx.imageEstimatorScript ? [ctx.imageEstimatorScript] : [],
    body,
  });
}

function modelFaq(page: ImageModelPage): Faq[] {
  const { model, provider } = page;
  const from = fromPrice(model);
  const faqs: Faq[] = [
    {
      question: `How much does ${model.displayName} cost per image?`,
      answer: `From ${formatImagePrice(from.usd)} per image${from.size === 'any' ? '' : ` at ${from.size}`}, at ${provider.name}'s standard rate.${model.prices.length > 1 ? ' Larger sizes or higher quality cost more; every price is in the table on this page.' : ''}`,
    },
    {
      question: `How is ${model.displayName} billed?`,
      answer: billingSentence(model, provider),
    },
  ];
  if (model.inputImage) {
    faqs.push({
      question: `Does ${model.displayName} charge for input images?`,
      answer:
        model.inputImage.usd === 0
          ? `No: ${provider.name} lists input images as free for this model.`
          : `Yes: ${formatImagePrice(model.inputImage.usd)} per input image${model.inputImage.note ? ` (${model.inputImage.note})` : ''}.`,
    });
  }
  return faqs;
}

function examplesGrid(model: ImageModel): string {
  const found = lookupPrice(model, '1K', 'standard') ?? { price: fromPrice(model) };
  const at = found.price.size === 'any' ? '' : ` at ${found.price.size}`;
  return [100, 1_000, 10_000]
    .map(
      (count) => `          <div class="card">
            <h3>${count.toLocaleString('en-US')} images a month</h3>
            <p class="big">${escapeHtml(formatImagePrice(count * found.price.usd))}<span class="unit"> / month</span></p>
            <p class="unit">${escapeHtml(formatImagePrice(count * found.price.usd * 12))} a year${escapeHtml(at)}, ${escapeHtml((QUALITY_WORDS[found.price.quality] ?? found.price.quality).toLowerCase())} quality</p>
          </div>`,
    )
    .join('\n');
}

export function renderImageModelPage(page: ImageModelPage, ctx: RenderContext): string {
  const today = ctx.generatedAt.slice(0, 10);
  const { model, provider } = page;
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Images', path: IMAGES_ROOT },
    { label: model.displayName, path: null },
  ];
  const faqs = modelFaq(page);
  const from = fromPrice(model);
  const extras: string[] = [];
  if (model.inputImage) {
    extras.push(
      `<tr><th scope="row">Input images</th><td>${model.inputImage.usd === 0 ? 'Free' : `${escapeHtml(formatImagePrice(model.inputImage.usd))} each`}${model.inputImage.note ? ` &middot; ${escapeHtml(model.inputImage.note)}` : ''}</td></tr>`,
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
      '<tr><th scope="row">Use</th><td>Edits an existing image; it does not draw from a prompt alone</td></tr>',
    );
  extras.push(
    `<tr><th scope="row">Status</th><td>${model.status === 'current' ? 'Current' : model.status === 'preview' ? 'Preview' : retirementStatus(model.shutdownDate, today)}</td></tr>`,
  );

  const estimatorModels = comparable(model) ? [model, ...page.neighbours] : page.neighbours;
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(model.displayName)} price per image</h1>
        <p class="lede">
          ${escapeHtml(provider.name)} &middot; <code>${escapeHtml(model.vendorModelId)}</code> &middot;
          from ${escapeHtml(formatImagePrice(from.usd))} per image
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

        ${imageEstimator(ctx, page.catalogRef, estimatorModels, `Estimate ${model.displayName} against other models`)}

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
            <tr><th scope="row">Provider</th><td><a href="${escapeHtml(href(ctx, `/providers/${provider.id}/`))}">${escapeHtml(provider.name)}</a></td></tr>
            ${extras.join('\n            ')}
          </tbody></table>
        </div>

        <h2 id="source">Where these numbers come from</h2>
        ${sourceCard(model, provider)}
        <p><a href="${escapeHtml(href(ctx, IMAGES_ROOT))}">Every image model&rsquo;s price</a></p>
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'image-model',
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
    scripts: ctx.imageEstimatorScript ? [ctx.imageEstimatorScript] : [],
    body,
  });
}

export function renderImageCompareIndex(set: ImagePageSet, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Images', path: IMAGES_ROOT },
    { label: 'Compare', path: null },
  ];
  const rows = set.comparisons
    .map((pair) => {
      const a = headlinePrice(pair.a.model);
      const b = headlinePrice(pair.b.model);
      return `            <tr>
              <td><a href="${escapeHtml(href(ctx, pair.path))}">${escapeHtml(pair.a.model.displayName)} vs ${escapeHtml(pair.b.model.displayName)}</a></td>
              <td class="num">${escapeHtml(formatImagePrice(a.usd))}</td>
              <td class="num">${escapeHtml(formatImagePrice(b.usd))}</td>
            </tr>`;
    })
    .join('\n');
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>Compare AI image models by price</h1>
        <p class="lede">
          Each current image model set against the two models from other providers priced nearest to it.
          The figures are each model&rsquo;s price per image at 1K and standard quality where offered.
        </p>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per image</caption>
            <thead><tr><th>Comparison</th><th class="num">First</th><th class="num">Second</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        <p><a href="${escapeHtml(href(ctx, `${IMAGES_ROOT}#estimate`))}">Compare up to four models on your own workload</a></p>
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
        name: 'Compare AI image models by price',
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

export function imageVerdict(pair: ImageComparisonPage): string {
  const a = lookupPrice(pair.a.model, '1K', 'standard') ?? { price: fromPrice(pair.a.model) };
  const b = lookupPrice(pair.b.model, '1K', 'standard') ?? { price: fromPrice(pair.b.model) };
  if (a.price.usd === b.price.usd) {
    return `${pair.a.model.displayName} and ${pair.b.model.displayName} cost the same at their like-for-like price, ${formatImagePrice(a.price.usd)} per image.`;
  }
  const [cheap, dear, cp, dp] =
    a.price.usd < b.price.usd
      ? [pair.a.model, pair.b.model, a.price.usd, b.price.usd]
      : [pair.b.model, pair.a.model, b.price.usd, a.price.usd];
  const pct = Math.round((1 - cp / dp) * 100);
  return `${cheap.displayName} costs ${formatImagePrice(cp)} per image against ${formatImagePrice(dp)} for ${dear.displayName}: ${pct}% less, or ${formatImagePrice((dp - cp) * 1000)} saved per 1,000 images.`;
}

/** The box a comparison opens with: who is cheaper, then whether that holds at every size. */
export function imageHeadline(pair: ImageComparisonPage): string {
  const sizes = [...new Set([...sizesOf(pair.a.model), ...sizesOf(pair.b.model)])].filter((s) => s !== 'any');
  const at = (model: ImageModel, size: ImageSize) => lookupPrice(model, size, 'standard')?.price.usd;
  const a = lookupPrice(pair.a.model, '1K', 'standard')?.price ?? fromPrice(pair.a.model);
  const b = lookupPrice(pair.b.model, '1K', 'standard')?.price ?? fromPrice(pair.b.model);
  return `${imageVerdict(pair)} ${acrossOptions({
    names: [pair.a.model.displayName, pair.b.model.displayName],
    lead: Math.sign(a.usd - b.usd),
    options: sizes.map((size) => ({
      label: SIZE_WORDS[size] ?? size,
      prices: [at(pair.a.model, size), at(pair.b.model, size)],
    })),
    kind: ['size', 'sizes'],
    format: formatImagePrice,
  })}`;
}

function compareFaq(pair: ImageComparisonPage): Faq[] {
  return [
    {
      question: `Which is cheaper, ${pair.a.model.displayName} or ${pair.b.model.displayName}?`,
      answer: imageVerdict(pair),
    },
    {
      question: 'Is the cheaper model the better choice?',
      answer:
        'Not necessarily. Image models differ in style, text rendering and how closely they follow a prompt. Try both on your own prompts before choosing on price alone.',
    },
  ];
}

export function renderImageComparisonPage(pair: ImageComparisonPage, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Images', path: IMAGES_ROOT },
    { label: 'Compare', path: IMAGE_COMPARE_ROOT },
    { label: `${pair.a.model.displayName} vs ${pair.b.model.displayName}`, path: null },
  ];
  const sizes = [...new Set([...sizesOf(pair.a.model), ...sizesOf(pair.b.model)])].filter((s) => s !== 'any');
  const quality: EstimatorQuality = 'standard';
  const cell = (model: ImageModel, size: ImageSize) => {
    const found = lookupPrice(model, size, quality);
    return found ? escapeHtml(formatImagePrice(found.price.usd)) : '<span class="muted">not listed</span>';
  };
  const rows = (sizes.length > 0 ? sizes : (['any'] as const))
    .map(
      (size) => `            <tr>
              <th scope="row">${escapeHtml(SIZE_WORDS[size] ?? size)}</th>
              <td class="num">${cell(pair.a.model, size)}</td>
              <td class="num">${cell(pair.b.model, size)}</td>
            </tr>`,
    )
    .join('\n');
  const faqs = compareFaq(pair);
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(pair.a.model.displayName)} vs ${escapeHtml(pair.b.model.displayName)}</h1>
        ${verdictCard(imageHeadline(pair))}
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per image at standard quality (each vendor&rsquo;s middle tier where it has several)</caption>
            <thead><tr><th>Size</th><th class="num"><a href="${escapeHtml(href(ctx, pair.a.path))}">${escapeHtml(pair.a.model.displayName)}</a></th><th class="num"><a href="${escapeHtml(href(ctx, pair.b.path))}">${escapeHtml(pair.b.model.displayName)}</a></th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        ${imageEstimator(ctx, pair.a.catalogRef, [pair.a.model, pair.b.model], 'Price your own month of images')}
        <h2>Where these numbers come from</h2>
        <p>
          ${escapeHtml(pair.a.model.displayName)}: <a href="${escapeHtml(pair.a.model.provenance.verifiedUrl)}" rel="nofollow noopener">${escapeHtml(pair.a.provider.name)}&rsquo;s pricing page</a>, read ${escapeHtml(pair.a.model.provenance.lastVerified)}.
          ${escapeHtml(pair.b.model.displayName)}: <a href="${escapeHtml(pair.b.model.provenance.verifiedUrl)}" rel="nofollow noopener">${escapeHtml(pair.b.provider.name)}&rsquo;s pricing page</a>, read ${escapeHtml(pair.b.model.provenance.lastVerified)}.
        </p>
${faqSection(faqs)}      </main>`;
  return layout(ctx, {
    pageType: 'image-comparison',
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
    scripts: ctx.imageEstimatorScript ? [ctx.imageEstimatorScript] : [],
    body,
  });
}

/** A provider page's image models, as rows: name, path and "from" price. */
export function imagesByProvider(
  set: ImagePageSet,
): Map<string, { name: string; path: string; from: string; status: string }[]> {
  const map = new Map<string, { name: string; path: string; from: string; status: string }[]>();
  for (const page of [...set.models].sort(
    (a, b) => headlinePrice(a.model).usd - headlinePrice(b.model).usd,
  )) {
    const list = map.get(page.provider.id) ?? [];
    list.push({
      name: page.model.displayName,
      path: page.path,
      from: formatImagePrice(fromPrice(page.model).usd),
      status: page.model.status,
    });
    map.set(page.provider.id, list);
  }
  return map;
}
