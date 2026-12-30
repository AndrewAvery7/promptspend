/**
 * `/llm-price-sites-compared/`: other places to look up an LLM price, and when
 * each one is the better choice.
 *
 * NOT PUBLISHED. Naming other companies' sites on ours is the owner's call, so
 * the build leaves this page out until the switch below says otherwise. While it
 * is off nothing is written, linked, listed in a sitemap or named in llms.txt;
 * `scripts/check-seo.ts` fails if any trace of it reaches the built site. Read it
 * with `npx tsx scripts/preview-price-sites.ts <output folder>`.
 *
 * Every statement about another site was read on that site on `CHECKED_ON`, at
 * the address given beside it. "None seen" means we looked and did not find one,
 * which is weaker than "none". Read them all again before switching this on if
 * more than a month has passed.
 */
import { formatCount, formatDay } from '../engine/format';
import type { PricingCatalog } from '../pricing/types';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  href,
  layout,
  type RenderContext,
} from './render';

/** Change to `true` to publish the page. */
export const PUBLISH_PRICE_SITES: boolean = false;

export const PRICE_SITES_PATH = '/llm-price-sites-compared/';
export const CHECKED_ON = '2026-12-29';

export interface PriceSite {
  name: string;
  url: string;
  models: string;
  updated: string;
  sourcePerPrice: string;
  history: string;
  api: string;
  corrections: string;
  /** When this one is the right choice. */
  bestFor: string;
  /** Where the row was read. */
  readAt: readonly string[];
}

export interface OwnFigures {
  models: number;
  providers: number;
  historyFrom: string;
  /** Models whose price we take from LiteLLM's public list, not the vendor's page. */
  fromLiteLlm: number;
}

/** Our own row, counted from the catalog on every build. */
export function ownFigures(catalog: PricingCatalog, historyFrom: string): OwnFigures {
  return {
    models: catalog.models.length,
    providers: catalog.providers.length,
    historyFrom,
    fromLiteLlm: catalog.models.filter((model) => model.provenance.source === 'litellm').length,
  };
}

export function priceSites(own: OwnFigures): PriceSite[] {
  const sites: PriceSite[] = [
    {
      name: 'AI Pricing Guru',
      url: 'https://www.aipricing.guru/',
      models: '157 current models from 22 providers, and 106 subscription plans',
      updated: 'Daily, though not every price is checked again each day',
      sourcePerPrice: 'Yes, on the page and in its data',
      history: 'Yes, with a public change log',
      api: 'Yes, no key',
      corrections:
        'By request: it says it fixes confirmed errors within 24 hours and marks corrected articles. No separate log seen',
      bestFor:
        'You want subscription plans next to API prices, or want to compare renting a server with using an API. It earns commission on some links.',
      readAt: [
        'https://www.aipricing.guru/',
        'https://www.aipricing.guru/methodology/',
        'https://www.aipricing.guru/editorial-policy/',
        'https://www.aipricing.guru/api-docs/',
        'https://www.aipricing.guru/changelog/',
        'https://www.aipricing.guru/self-hosted-ai-model-costs/',
      ],
    },
    {
      name: 'Artificial Analysis',
      url: 'https://artificialanalysis.ai/',
      models: '834 models',
      updated: 'No schedule seen',
      sourcePerPrice: 'In general: it says prices are the ones providers list. No link for each price seen',
      history: 'Charts for groups of models; none seen for a single model',
      api: 'Yes, with an account and a key. Its page describes test results; we did not confirm that prices are included',
      corrections: 'None seen',
      bestFor: 'You need to know how good or how fast a model is. It runs its own tests, which we do not.',
      readAt: [
        'https://artificialanalysis.ai/models',
        'https://artificialanalysis.ai/methodology',
        'https://artificialanalysis.ai/trends',
        'https://artificialanalysis.ai/changelog',
        'https://artificialanalysis.ai/api-reference',
      ],
    },
    {
      name: 'LiteLLM',
      url: 'https://models.litellm.ai/',
      models:
        'More than 7,900 entries in its price file, counting each host separately. Its website groups them into 2,605 models',
      updated: 'Several times on the day we looked',
      sourcePerPrice: 'For about 8 in 10 entries',
      history: 'Through its public code history',
      api: 'A public file, no key',
      corrections: 'Through its public code history',
      bestFor: 'You use the same model through many clouds and need each one’s price in your code.',
      readAt: [
        'https://models.litellm.ai/',
        'https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json',
      ],
    },
    {
      name: 'llm-prices.com',
      url: 'https://www.llm-prices.com/',
      models: '202 prices',
      updated: 'When somebody edits it; last on Dec 21, 2026',
      sourcePerPrice: 'None seen in its data',
      history: 'Yes, as a dated file',
      api: 'A public file, no key',
      corrections: 'Through its public code history',
      bestFor: 'You want a quick, simple calculator with a price table under it.',
      readAt: [
        'https://www.llm-prices.com/',
        'https://www.llm-prices.com/current-v1.json',
        'https://www.llm-prices.com/historical-v1.json',
        'https://github.com/simonw/llm-prices',
      ],
    },
    {
      name: 'models.dev',
      url: 'https://models.dev/',
      models: '330 providers, with the same model listed under each host',
      updated: 'When contributors or its own automatic updates send changes; many on the day we looked',
      sourcePerPrice: 'A link for each provider, not each price',
      history: 'Through its public code history',
      api: 'Yes, no key',
      corrections: 'Through its public code history',
      bestFor:
        'You are building a tool and need what a model can do, such as image input or tool use, as well as its price.',
      readAt: [
        'https://models.dev/',
        'https://models.dev/api.json',
        'https://github.com/anomalyco/models.dev',
      ],
    },
    {
      name: 'OpenRouter',
      url: 'https://openrouter.ai/models',
      models: '491 models it can route to',
      updated: 'Live: these are the rates it bills',
      sourcePerPrice: 'It says it passes on each provider’s own price with no markup',
      history: 'Yes, a chart on the model page we opened',
      api: 'Yes, no key to read the list',
      corrections: 'None seen',
      bestFor: `You buy through OpenRouter. Its page shows the rate each request is billed at. A fee is added when you buy credits: on ${formatDay(CHECKED_ON)} it was 5.5% by card on the Standard plan, with a minimum of $0.80, and 8% on Business.`,
      readAt: [
        'https://openrouter.ai/models',
        'https://openrouter.ai/pricing',
        'https://openrouter.ai/docs/faq',
        'https://openrouter.ai/openai/gpt-6.2-sol',
        'https://openrouter.ai/docs/guides/overview/models',
        'https://openrouter.ai/api/v1/models',
      ],
    },
    {
      name: 'Price Per Token',
      url: 'https://pricepertoken.com/',
      models: '808 tracked models',
      updated: 'Daily, it says, with a time for the whole page',
      sourcePerPrice:
        'In general: it names provider APIs, OpenRouter and Helicone. No link for each price seen',
      history: 'Charts for models on OpenRouter',
      api: 'An MCP server for coding tools, no key',
      corrections: 'None seen',
      bestFor: 'You want the lowest price across many hosts, with test scores beside it.',
      readAt: [
        'https://pricepertoken.com/',
        'https://pricepertoken.com/pricing-page/model/openai-gpt-6.2-sol',
        'https://pricepertoken.com/mcp',
        'https://pricepertoken.com/pricing-history',
      ],
    },
    {
      name: 'PromptSpend',
      url: '/',
      models: `${own.models} models from ${own.providers} providers, retired ones included`,
      updated: 'Every morning',
      sourcePerPrice: `Yes, with the day it was last checked. ${formatCount(own.fromLiteLlm)} of the ${formatCount(own.models)} prices come from LiteLLM’s public list, not the vendor’s page, and are labeled`,
      history: `Yes, since ${formatDay(own.historyFrom)}`,
      api: 'Yes, no key',
      corrections: 'Yes, a public log',
      bestFor:
        'You want to see where a price came from and when it was last checked, or what a whole chat or job will cost. AI Pricing Guru also links its sources and has calculators. We do not test speed or quality: our capability score is a rough estimate of our own. We list fewer models than most sites here.',
      readAt: ['/about/', '/data/', '/api/', '/corrections/'],
    },
  ];
  return sites.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** An address short enough for a phone: a file inside a repository is shown as the repository. */
const addressLabel = (url: string): string =>
  url
    .replace(/^https:\/\/(www\.)?/, '')
    .replace(/^(github\.com\/[^/]+\/[^/]+)\/.*$/, '$1')
    .replace(/\/$/, '') || '/';

export function renderPriceSitesPage(own: OwnFigures, ctx: RenderContext): string {
  const sites = priceSites(own);
  const heading = 'LLM price comparison sites, compared';
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Price sites compared', path: null },
  ];
  const link = (url: string, label: string): string =>
    url.startsWith('/')
      ? `<a href="${escapeHtml(href(ctx, url))}">${escapeHtml(label)}</a>`
      : `<a href="${escapeHtml(url)}" rel="noopener">${escapeHtml(label)}</a>`;
  const when = formatDay(CHECKED_ON);
  const answer = `On ${when}, no single site was best for everything. Use OpenRouter for the rates you pay through OpenRouter, before its fee for buying credits. Use Artificial Analysis for speed and quality, and a site that shows its sources, such as AI Pricing Guru or PromptSpend, to check what a vendor charges.`;
  const columns = [
    'Site',
    'Models covered',
    'Updated',
    'Source for each price',
    'Price history',
    'Free data access',
    'Corrections log',
  ];
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${heading}</h1>
        <p class="lede">We make PromptSpend, one of the sites below. We checked every site on ${when}, and list them by name. They can change at any time.</p>
        <section class="card answer" aria-label="Short answer">
          <p class="answer-text">${answer}</p>
        </section>

        <h2 id="table">What each site offers</h2>
        <p>“None seen” means we looked on the pages listed below and did not find it, not that it does not exist.</p>
        <div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">Eight places to look up an LLM price, as we found them on ${when}</caption>
            <thead><tr>${columns.map((name) => `<th scope="col">${name}</th>`).join('')}</tr></thead>
            <tbody>
${sites
  .map(
    (site) =>
      `              <tr><td>${link(site.url, site.name)}</td>${[site.models, site.updated, site.sourcePerPrice, site.history, site.api, site.corrections].map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>
        <p class="note">
          The model counts do not measure the same thing. Some sites count a model once; others count it again for each
          company that hosts it.
        </p>
        <p>
          PromptSpend uses two of these sites. ${formatCount(own.fromLiteLlm)} of our ${formatCount(own.models)} prices come from LiteLLM’s public list. We also
          compare our prices with OpenRouter’s. A difference there makes us look again, but never changes a price by itself.
        </p>

        <h2 id="which">When to use which</h2>
        <ul>
${sites.map((site) => `          <li><strong>${escapeHtml(site.name)}.</strong> ${escapeHtml(site.bestFor)}</li>`).join('\n')}
        </ul>

        <h2 id="check">Always check the last step yourself</h2>
        <p>
          Every site here can be out of date, ours included. Before you commit real money, open the vendor’s own
          pricing page and read the number there.
        </p>

        <h2 id="read">What we read</h2>
        <ul>
${sites.map((site) => `          <li>${escapeHtml(site.name)}: ${site.readAt.map((url) => link(url, addressLabel(url))).join(', ')}</li>`).join('\n')}
        </ul>
        <p>
          Something wrong or out of date about your site? Write to
          <!--email_off--><a href="mailto:info@promptspend.com">info@promptspend.com</a><!--/email_off--> and we will fix it.
        </p>
      </main>`;
  const description = `Eight LLM price sites side by side, checked ${when}: models covered, updates, sources, price history, free data and corrections, and when to use each.`;
  return layout(ctx, {
    pageType: 'feature',
    path: PRICE_SITES_PATH,
    title: heading,
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, PRICE_SITES_PATH),
      {
        '@type': 'WebPage',
        name: heading,
        url: absolute(ctx, PRICE_SITES_PATH),
        description,
        dateModified: CHECKED_ON,
      },
    ],
    body,
  });
}
