/**
 * The pages people arrive at with a question: the cheapest model for a job and
 * the price index. `build-pages.ts` calls this once and gets back what the
 * sitemap and llms.txt need, so a new page of this kind is added here alone.
 */
import type { PricingCatalog } from '@/lib/pricing/types';
import type { PriceHistory } from '@/lib/pricing/history';
import { blendedPricing, type PageSet } from '@/lib/seo/pages';
import {
  answerText,
  buildJobPages,
  CHEAPEST_PATH,
  HIGH_SCORE,
  renderCheapestIndex,
  renderJobPage,
} from '@/lib/seo/cheapest-pages';
import { offPeak } from '@/lib/seo/figures';
import { buildPriceIndex, median, priceIndexCsv, type DatedCatalog } from '@/lib/seo/price-index';
import {
  indexChartSvg,
  indexFacts,
  PRICE_INDEX_CHART,
  PRICE_INDEX_CSV,
  PRICE_INDEX_JSON,
  PRICE_INDEX_PATH,
  publishedPriceIndex,
  renderPriceIndexPage,
  type IndexExtras,
} from '@/lib/seo/price-index-page';
import { BILL_CHECK_PATH, renderBillCheckPage } from '@/lib/seo/bill-check-page';
import { qualityHtml, type QualityList } from '@/lib/seo/quality';
import { EMBED_PATH, embedFile, embedSvg, embedTables, renderEmbedPage } from '@/lib/seo/embed-page';
import { PLAN_PAGE_PATH, renderPlanPage, type PlanVendor } from '@/lib/seo/plan-page';
import {
  CHECKED_ON,
  ownFigures,
  PRICE_SITES_PATH,
  PUBLISH_PRICE_SITES,
  renderPriceSitesPage,
} from '@/lib/seo/price-sites-page';
import type { RenderContext } from '@/lib/seo/render';
import { renderSpeechPage, SPEECH_PAGES, speechLastmod } from '@/lib/seo/speech-pages';
import type { SpeechAndReranking } from '@/lib/unit-prices';

export interface GuideInput {
  catalog: PricingCatalog;
  set: PageSet;
  asOf: Date;
  catalogs: readonly DatedCatalog[];
  history: PriceHistory;
  plans: readonly PlanVendor[];
  /** Address of the copy button's script. */
  copyScript: string | undefined;
  /** Address of the bill checker's script. */
  billCheckScript?: string | undefined;
  /** Quality and speed by model: a sample file until the real one may be used. */
  quality?: QualityList;
  /** Speech and re-ranking prices, from `data/speech-and-reranking.json`. */
  speech: SpeechAndReranking;
  /** Address of their calculator's script. */
  unitPriceScript?: string | undefined;
}

export interface GuideOutput {
  /** Site-relative file to its contents. */
  files: { path: string; contents: string }[];
  sitemap: { path: string; lastmod: string }[];
  /** For llms.txt. */
  llms: { path: string; title: string; text: string }[];
}

export function indexExtras(catalog: PricingCatalog, set: PageSet): IndexExtras {
  const names = new Map(catalog.providers.map((provider) => [provider.id, provider.name]));
  const modelPaths = Object.fromEntries(set.models.map((page) => [page.id, page.path]));
  const current = catalog.models.filter(
    (m) =>
      m.status === 'current' && m.specialty === undefined && m.aliasOf === undefined && m.pricing.input > 0,
  );
  const [cheapest] = current
    .filter((m) => (m.capabilityIndex ?? 0) >= HIGH_SCORE)
    .map((m) => ({
      model: m.displayName,
      provider: names.get(m.providerId) ?? m.providerId,
      path: modelPaths[m.id],
      blended: blendedPricing(m.pricing),
    }))
    .sort((a, b) => a.blended - b.blended || a.model.localeCompare(b.model));
  return {
    cheapestScored: cheapest ?? null,
    outputRatio: median(current.map((m) => m.pricing.output / m.pricing.input)),
    models: current.length,
    modelPaths,
    offPeak: Object.fromEntries(
      current.flatMap((m) => {
        const hours = offPeak(m.pricing);
        return hours ? [[m.id, hours.percentOff]] : [];
      }),
    ),
  };
}

/** `publishPriceSites` is only passed by the test; the build uses the switch. */
export function guidePages(
  input: GuideInput,
  ctx: RenderContext,
  publishPriceSites = PUBLISH_PRICE_SITES,
): GuideOutput {
  const { catalog, set, asOf, catalogs, history, plans, copyScript, billCheckScript, quality, speech } =
    input;
  const page = (path: string): string => `${path.replace(/^\//, '')}index.html`;

  const jobs = buildJobPages(catalog, set, asOf);
  const index = buildPriceIndex(catalogs, history.rows);
  const extras = indexExtras(catalog, set);
  const lastmod = set.modelsIndex.lastmod;
  const embeds = embedTables(catalog, asOf);
  const checkedOn = ctx.generatedAt.slice(0, 10);
  const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

  return {
    files: [
      {
        path: page(CHEAPEST_PATH),
        contents: renderCheapestIndex(
          jobs,
          ctx,
          publishPriceSites ? PRICE_SITES_PATH : null,
          quality ? qualityHtml(quality, catalog, asOf) : '',
        ),
      },
      ...jobs.map((job) => ({ path: page(job.path), contents: renderJobPage(job, jobs, ctx) })),
      {
        path: page(PRICE_INDEX_PATH),
        contents: renderPriceIndexPage(index, extras, lastmod, copyScript, ctx),
      },
      {
        path: page(PLAN_PAGE_PATH),
        contents: renderPlanPage(plans, catalog, extras.modelPaths, asOf, lastmod, ctx),
      },
      { path: page(BILL_CHECK_PATH), contents: renderBillCheckPage(billCheckScript, lastmod, ctx) },
      ...(publishPriceSites
        ? [
            {
              path: page(PRICE_SITES_PATH),
              contents: renderPriceSitesPage(ownFigures(catalog, history.firstDate), ctx),
            },
          ]
        : []),
      { path: page(EMBED_PATH), contents: renderEmbedPage(embeds, copyScript, lastmod, ctx) },
      ...SPEECH_PAGES.map((entry) => ({
        path: page(entry.path),
        contents: renderSpeechPage(entry, speech, asOf, input.unitPriceScript, ctx),
      })),
      ...embeds.map((table) => ({
        path: embedFile(table),
        contents: embedSvg(table, checkedOn, asOf, new URL(ctx.siteUrl).host),
      })),
      { path: PRICE_INDEX_CHART, contents: indexChartSvg(index.points, 'file') },
      { path: PRICE_INDEX_CSV, contents: priceIndexCsv(index) },
      { path: PRICE_INDEX_JSON, contents: json(publishedPriceIndex(index, extras, ctx.siteUrl)) },
    ],
    sitemap: [
      ...[
        CHEAPEST_PATH,
        ...jobs.map((job) => job.path),
        PRICE_INDEX_PATH,
        PLAN_PAGE_PATH,
        BILL_CHECK_PATH,
        EMBED_PATH,
      ].map((path) => ({
        path,
        lastmod,
      })),
      ...SPEECH_PAGES.map((entry) => ({ path: entry.path, lastmod: speechLastmod(entry, speech) })),
      ...(publishPriceSites ? [{ path: PRICE_SITES_PATH, lastmod: CHECKED_ON }] : []),
    ],
    llms: [
      ...jobs.map((job) => ({
        path: job.path,
        title: `Cheapest LLM for ${job.job.name}`,
        text: answerText(job),
      })),
      {
        path: PRICE_INDEX_PATH,
        title: 'LLM API Price Index',
        text: indexFacts(index, extras)
          .slice(0, 3)
          .map((fact) => fact.text)
          .join(' '),
      },
      {
        path: PLAN_PAGE_PATH,
        title: 'Coding plan or API: which costs less?',
        text: 'the number of coding sessions a month at which each main coding plan costs the same as the API, worked out from today’s prices',
      },
      {
        path: BILL_CHECK_PATH,
        title: 'Check an AI bill',
        text: 'paste a usage export from OpenAI, the Claude Console or ccusage to see what each model should have cost at list prices; runs in the browser, nothing uploaded',
      },
      ...SPEECH_PAGES.map((entry) => ({ path: entry.path, title: entry.heading, text: entry.llms })),
      {
        path: EMBED_PATH,
        title: 'Embed a live price table',
        text: 'price tables for a blog, docs page or README, as one self-updating SVG picture with no script and no cookies',
      },
    ],
  };
}
