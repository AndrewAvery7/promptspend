/**
 * `/embed/`: price tables other people can put on their own pages.
 *
 * Each table is one SVG picture, drawn again with every build. A picture sets
 * no cookie, runs no script and loads nothing else, on our side or on theirs,
 * and it works in a README or a newsletter where a frame would be stripped.
 * This site also refuses to be framed, on purpose, so nobody can put its
 * buttons under their own. The one thing of ours that may be framed is the
 * calculator below, which lives on promptspend.dev (`src/lib/embed/calculator.ts`).
 */
import { EMBED_CALCULATOR_PATH, EMBED_SANDBOX, inCalculator } from '../embed/calculator';
import { formatDay, formatListPrice, formatShortDay } from '../engine/format';
import { effectivePricing } from '../engine/cost';
import { isSpecialized } from '../pricing/specialty';
import type { Model, PricingCatalog } from '../pricing/types';
import { HIGH_SCORE } from './cheapest-pages';
import { blendedPricing } from './pages';
import { copyBlock } from './price-index-page';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  href,
  layout,
  type RenderContext,
} from './render';

export const EMBED_PATH = '/embed/';

const ROWS = 6;
const VENDORS = [
  { id: 'openai', name: 'OpenAI' },
  { id: 'anthropic', name: 'Claude' },
  { id: 'google', name: 'Gemini' },
];

export interface EmbedTable {
  slug: string;
  title: string;
  /** The page a click on the table opens. */
  path: string;
  models: Model[];
}

const bestFirst = (a: Model, b: Model): number =>
  (b.capabilityIndex ?? 0) - (a.capabilityIndex ?? 0) || a.id.localeCompare(b.id);

/** Chosen by rule from the catalog, so a table never shows a retired model. */
export function embedTables(catalog: PricingCatalog, asOf: Date): EmbedTable[] {
  const live = catalog.models.filter(
    (m) =>
      m.status === 'current' &&
      m.aliasOf === undefined &&
      !isSpecialized(m) &&
      m.provenance.stale !== true &&
      m.pricing.input > 0,
  );
  const from = (vendor: string): Model[] => live.filter((m) => m.providerId === vendor).sort(bestFirst);
  const cost = (m: Model): number => blendedPricing(effectivePricing(m.pricing, asOf));
  return [
    {
      slug: 'popular',
      title: 'Top models from OpenAI, Anthropic and Google',
      path: '/models/',
      models: VENDORS.flatMap(({ id }) => from(id).slice(0, ROWS / VENDORS.length)),
    },
    {
      slug: 'cheapest',
      title: `Cheapest models scored ${HIGH_SCORE} or more`,
      path: '/cheapest/',
      models: live
        .filter((m) => (m.capabilityIndex ?? 0) >= HIGH_SCORE)
        .sort((a, b) => cost(a) - cost(b) || a.id.localeCompare(b.id))
        .slice(0, ROWS),
    },
    ...VENDORS.map(({ id, name }) => ({
      slug: id,
      title: `${name} API prices`,
      path: `/providers/${id}/`,
      models: from(id).slice(0, ROWS),
    })),
  ];
}

const WIDTH = 480;
const ROW = 34;
const HEAD = 78;
const FOOT = 44;
export const embedHeight = (table: EmbedTable): number => HEAD + table.models.length * ROW + FOOT;

/** When a promotional price is shown, the day it ends; otherwise nothing. */
const promoEnd = (model: Model, asOf: Date, say: (day: string) => string): string =>
  model.pricing.intro && effectivePricing(model.pricing, asOf) !== model.pricing
    ? say(formatShortDay(model.pricing.intro.until))
    : '';

export function embedSvg(table: EmbedTable, checkedOn: string, asOf: Date, host: string): string {
  const height = embedHeight(table);
  const text = (x: number, y: number, style: string, value: string, end = false): string =>
    `<text x="${x}" y="${y}" class="${style}"${end ? ' text-anchor="end"' : ''}>${escapeHtml(value)}</text>`;
  const rows = table.models.map((model, i) => {
    const { input, output } = effectivePricing(model.pricing, asOf);
    const y = HEAD + i * ROW;
    return (
      `<line x1="16" x2="${WIDTH - 16}" y1="${y}" y2="${y}"/>` +
      `<text x="16" y="${y + 22}" class="name">${escapeHtml(model.displayName)}${promoEnd(model, asOf, (day) => `<tspan class="unit" dx="8">until ${day}</tspan>`)}</text>` +
      text(372, y + 22, 'price', formatListPrice(input), true) +
      text(WIDTH - 16, y + 22, 'price', formatListPrice(output), true)
    );
  });
  const said = table.models.map((model) => {
    const { input, output } = effectivePricing(model.pricing, asOf);
    return `${model.displayName}: ${formatListPrice(input)} input, ${formatListPrice(output)} output${promoEnd(model, asOf, (day) => `, until ${day}`)}`;
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img" aria-labelledby="t d">` +
    `<title id="t">${escapeHtml(table.title)}</title><desc id="d">US dollars per million tokens. ${escapeHtml(said.join('. '))}. Prices from PromptSpend, checked ${escapeHtml(formatDay(checkedOn))}.</desc>` +
    '<style>text{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:14px;fill:#101828}.box{fill:#fff;stroke:#d0d7e5}line{stroke:#e4e8f0}.title{font-size:16px;font-weight:700}.unit{font-size:12px;fill:#4d5870}.price{font-variant-numeric:tabular-nums;font-weight:600}@media (prefers-color-scheme:dark){text{fill:#eef1f8}.box{fill:#10151f;stroke:#2c3548}line{stroke:#232b3b}.unit{fill:#aab4c8}}</style>' +
    `<rect class="box" x=".5" y=".5" width="${WIDTH - 1}" height="${height - 1}" rx="12"/>` +
    text(16, 30, 'title', table.title) +
    text(16, 64, 'unit', '$ per 1M tokens') +
    text(372, 64, 'unit', 'Input', true) +
    text(WIDTH - 16, 64, 'unit', 'Output', true) +
    rows.join('') +
    `<line x1="16" x2="${WIDTH - 16}" y1="${height - FOOT}" y2="${height - FOOT}"/>` +
    text(16, height - 17, 'unit', `Prices from PromptSpend (${host}), checked ${formatDay(checkedOn)}`) +
    '</svg>'
  );
}

export const embedFile = (table: EmbedTable): string => `embed/${table.slug}.svg`;

const CALCULATOR_URL = `https://promptspend.dev${EMBED_CALCULATOR_PATH}/`;

/** The frame at a height that fits it: wide enough for a blog column, or a phone. */
const frame = (query: string, style: string): string =>
  `<iframe src="${CALCULATOR_URL}${query}" title="AI model cost calculator by PromptSpend" sandbox="${EMBED_SANDBOX}" referrerpolicy="no-referrer" loading="lazy" style="${style}"></iframe>`;

function calculatorSection(tables: readonly EmbedTable[]): string {
  // Chosen by rule, so a retired model never leaves the example pointing at nothing.
  const [model, compare] = tables.flatMap((table) => table.models).filter(inCalculator);
  const start = `?${model ? `model=${model.id}&` : ''}${compare && compare !== model ? `compare=${compare.id}&` : ''}input=2000&output=400&requests=500&theme=light`;
  const box = 'border:1px solid #8a94a8;border-radius:12px';
  return `        <h2 id="calculator">A calculator for your readers</h2>
        <p>Readers pick one or two models, type their own figures and see the month&rsquo;s bill with the sum. <a href="${CALCULATOR_URL}" target="_blank" rel="noopener">See it on its own</a>.</p>
        <h3>For a blog column</h3>
        <p>It grows taller on a phone, so it fits both.</p>
        ${copyBlock('calculator-html', 'Copy the HTML', frame('', `width:100%;max-width:640px;height:max(440px,calc(1060px - 100vw));${box}`))}
        <h3>For a sidebar or a phone-only page</h3>
        ${copyBlock('calculator-narrow', 'Copy the HTML', frame('', `width:100%;max-width:360px;height:620px;${box}`))}
        <h3>Start with your own figures</h3>
        <p>Add them to the address. All of them are optional.</p>
        ${copyBlock('calculator-start', 'Copy the HTML', frame(start, `width:100%;max-width:640px;height:max(440px,calc(1060px - 100vw));${box}`).replace(/&/g, '&amp;'))}
        <ul>
          <li><code>model</code> and <code>compare</code>: a model&rsquo;s id, as the <a href="https://promptspend.dev/v1/models">pricing API</a> writes it.</li>
          <li><code>input</code> and <code>output</code>: tokens in one request, up to 200,000.</li>
          <li><code>requests</code>: requests a day, up to 100,000,000.</li>
          <li><code>theme</code>: <code>light</code> or <code>dark</code>. Leave it out to follow the reader&rsquo;s own setting.</li>
        </ul>
        <h3>What it can and cannot do on your page</h3>
        <ul>
          <li>It cannot read or change anything on your page. The <code>sandbox</code> setting in the snippet keeps it apart, so please leave it in.</li>
          <li>It has no sign-up, no ads and no visit tags. It stores nothing, and what your readers type stays in their browser until they follow the link.</li>
          <li>It has one link, back to the full calculator, which opens in a new tab with the reader&rsquo;s figures filled in. That click is the only use we count.</li>
          <li>Our server sees the reader&rsquo;s internet address when the frame loads, as any web server does.</li>
          <li>If your site has a content security policy, allow <code>frame-src https://promptspend.dev</code>.</li>
        </ul>`;
}

export function renderEmbedPage(
  tables: readonly EmbedTable[],
  copyScript: string | undefined,
  lastmod: string,
  ctx: RenderContext,
): string {
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Embed prices', path: null },
  ];
  const heading = 'Put live AI prices on your page';
  const description =
    'A free AI cost calculator and price tables for a blog, docs page or README. They update themselves every morning: no cookies, no account, no visit tags.';
  const url = (path: string): string => escapeHtml(absolute(ctx, path));
  const sections = tables
    .map((table) => {
      const image = url(`/${embedFile(table)}`);
      const page = url(table.path);
      const size = `width="${WIDTH}" height="${embedHeight(table)}"`;
      const html = `<a href="${page}" rel="nofollow"><img src="${image}" alt="${escapeHtml(table.title)}, dollars per million tokens" ${size} style="max-width:100%;height:auto"></a>
<p>Prices from <a href="${url('/')}" rel="nofollow">PromptSpend</a></p>`;
      const markdown = `[![${table.title}](${image})](${page})

Prices from [PromptSpend](${url('/')})`;
      return `        <h2 id="${table.slug}">${escapeHtml(table.title)}</h2>
        <p><img class="embed-preview" src="${escapeHtml(href(ctx, `/${embedFile(table)}`))}" alt="${escapeHtml(table.title)}, as it looks on your page" ${size} loading="lazy" /></p>
        <h3>For a web page</h3>
        ${copyBlock(`${table.slug}-html`, 'Copy the HTML', html)}
        <h3>For a README</h3>
        ${copyBlock(`${table.slug}-md`, 'Copy the Markdown', markdown)}`;
    })
    .join('\n');

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${heading}</h1>
        <p class="lede">Copy a calculator or one of these tables onto your page. Both update themselves when prices change.</p>
${calculatorSection(tables)}
        <h2 id="tables">Price tables</h2>
        <p>
          Each table is a picture. It runs no script, sets no cookie and collects nothing about your readers beyond what
          any web server sees when it sends a picture. It follows their light or dark setting. Please keep the line that says where the prices
          come from: the <a href="${escapeHtml(href(ctx, '/data/'))}">data is free to use</a> on that condition.
        </p>
        <p class="muted">Models are picked by our capability score, a rough estimate of how capable each one is. New models join by themselves.</p>
${sections}
        <h2 id="more">Need other models or your own design?</h2>
        <p>The <a href="${escapeHtml(href(ctx, '/api/'))}">pricing API</a> gives the same prices as JSON or CSV with no key, so you can draw them your own way.</p>
      </main>`;

  return layout(ctx, {
    pageType: 'feature',
    path: EMBED_PATH,
    title: 'Embed live AI model prices on your site, free',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, EMBED_PATH),
      {
        '@type': 'WebPage',
        name: heading,
        url: absolute(ctx, EMBED_PATH),
        description,
        dateModified: lastmod,
      },
    ],
    body,
    ...(copyScript ? { scripts: [copyScript] } : {}),
  });
}
