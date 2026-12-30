/**
 * `/embed/`: price tables other people can put on their own pages.
 *
 * Each table is one SVG picture, drawn again with every build. A picture sets
 * no cookie, runs no script and loads nothing else, on our side or on theirs,
 * and it works in a README or a newsletter where a frame would be stripped.
 * This site also refuses to be framed, on purpose, so nobody can put its
 * buttons under their own.
 */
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

export function renderEmbedPage(
  tables: readonly EmbedTable[],
  copyScript: string | undefined,
  lastmod: string,
  ctx: RenderContext,
): string {
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Embed a price table', path: null },
  ];
  const heading = 'Put live AI prices on your page';
  const description =
    'Free price tables for a blog, docs page or README. One picture that updates itself every morning: no script, no cookies, no account.';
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
        <p class="lede">Copy one of these tables onto a blog, a docs page or a README. It updates itself when prices change.</p>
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
