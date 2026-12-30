/**
 * `/price-index/`: the LLM API Price Index, written to be quoted.
 *
 * One headline number, one chart, a handful of facts that each have an address
 * of their own, and the exact words to use when citing them. The rules behind
 * the number are in `price-index.ts` and in plain words on the page.
 */
import { DATA_LICENSE } from '@/lib/license';
import { formatDay, formatPercent } from '../engine/format';
import { rateFigure } from './figures';
import { niceStep } from './price-chart';
import type { IndexMove, IndexPoint, PriceIndex } from './price-index';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  href,
  layout,
  type RenderContext,
} from './render';

export const PRICE_INDEX_PATH = '/price-index/';
export const PRICE_INDEX_CHART = 'price-index/chart.svg';
export const PRICE_INDEX_JSON = 'data/price-index.json';
export const PRICE_INDEX_CSV = 'data/price-index.csv';
const NAME = 'LLM API Price Index';
const MOVES_SHOWN = 5;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const monthName = (month: string, names = LONG_MONTHS): string =>
  `${names[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Two decimals: the index is a middle value, and a third would claim precision it has not got. */
const usd = (value: number): string => `$${value.toFixed(2)}`;

/** The change between two figures as the page prints them. */
function changeWords(from: number, to: number): string {
  const change = Number(to.toFixed(2)) / Number(from.toFixed(2)) - 1;
  if (Math.abs(change) < 0.005) return 'unchanged';
  return `${change < 0 ? 'down' : 'up'} ${formatPercent(Math.abs(change))}`;
}

export interface IndexExtras {
  /** Cheapest current model scored 90 or more, by blended rate, across every lab. */
  cheapestScored: { model: string; provider: string; path: string | undefined; blended: number } | null;
  /** How many times the input rate the output rate is, middle value over current models. */
  outputRatio: number;
  /** Current models counted for `outputRatio`. */
  models: number;
  modelPaths: Readonly<Record<string, string>>;
  /** Models priced by the time of day, by id: how much less they cost outside peak hours, in percent. */
  offPeak: Readonly<Record<string, number>>;
}

/**
 * Why the flagship figure moved since the month before: other models leading, or
 * the same models repriced. Without it a fall reads as a round of price cuts.
 */
export function whyItMoved(index: PriceIndex): string {
  const now = index.points.at(-1)!;
  const before = index.points.at(-2);
  if (!before || usd(before.flagship) === usd(now.flagship)) return '';
  const previous = new Map(before.flagships.map((member) => [member.providerId, member]));
  const pairs = now.flagships.flatMap((member) => {
    const old = previous.get(member.providerId);
    return old ? [{ old, member }] : [];
  });
  const swapped = pairs.filter(({ old, member }) => old.modelId !== member.modelId);
  const repriced = pairs.filter(
    ({ old, member }) => old.modelId === member.modelId && usd(old.blended) !== usd(member.blended),
  );
  if (swapped.length === 0) return '';
  const falling = now.flagship < before.flagship;
  const [example] = [...swapped]
    .filter(({ old, member }) => member.blended < old.blended === falling)
    .sort((a, b) => Math.abs(b.member.blended - b.old.blended) - Math.abs(a.member.blended - a.old.blended));
  const count = `${swapped.length} of the ${now.flagships.length} labs ${swapped.length === 1 ? 'has' : 'have'} a different flagship than at the end of ${monthName(before.month)}`;
  const same =
    repriced.length === 0
      ? `, and no lab changed the price of a flagship it kept. So the ${falling ? 'fall' : 'rise'} comes from labs leading with different models, not from price ${falling ? 'cuts' : 'rises'}`
      : `, and ${repriced.length} changed the price of the one ${repriced.length === 1 ? 'it' : 'they'} kept`;
  return `${count}${same}.${
    example
      ? ` For example, the flagship from ${example.member.provider} was ${example.old.model} at ${usd(example.old.blended)} and is now ${example.member.model} at ${usd(example.member.blended)}.`
      : ''
  }`;
}

/** "August and September 2026 were first recorded...", one sentence for each set of months that share a story. */
export function restatements(points: readonly IndexPoint[]): string[] {
  const groups = new Map<string, string[]>();
  for (const point of points) {
    const { restated } = point;
    if (!restated) continue;
    const moved = (['flagship', 'budget'] as const)
      .filter((key) => usd(restated[key]) !== usd(point[key]))
      .map((key) => `the ${key} figure from ${usd(restated[key])} to ${usd(point[key])}`);
    const why = restated.because
      .map(({ model, correctedOn }) => `${model} (corrected ${formatDay(correctedOn)})`)
      .join(', ');
    const story = `${moved.join(' and ')}${why ? `, because we had recorded a wrong price for ${why}` : ''}.`;
    groups.set(story, [...(groups.get(story) ?? []), monthName(point.month)]);
  }
  return [...groups].map(
    ([story, months]) => `We have restated ${new Intl.ListFormat('en-US').format(months)}: ${story}`,
  );
}

export interface IndexFact {
  id: string;
  text: string;
}

/** The facts worth quoting. Each keeps its id for good: other pages link to it. */
export function indexFacts(index: PriceIndex, extras: IndexExtras): IndexFact[] {
  const now = index.points.at(-1)!;
  const first = index.points[0]!;
  const when = formatDay(now.asOf);
  const labs = `${now.flagships.length} long-tracked labs`;
  return [
    {
      id: 'fact-flagship',
      text: `The middle price of a flagship AI model is ${usd(now.flagship)} per million tokens, across ${labs} (${when}).`,
    },
    {
      id: 'fact-budget',
      text: `The middle price of a budget AI model is ${usd(now.budget)} per million tokens, across the same labs (${when}).`,
    },
    {
      id: 'fact-since-start',
      text: `Since the end of ${monthName(first.month)}, the flagship price is ${changeWords(first.flagship, now.flagship)} and the budget price is ${changeWords(first.budget, now.budget)} (${when}).`,
    },
    {
      id: 'fact-same-model',
      text: `Prices of models already on sale rarely move. Of the models sold on both ${formatDay(index.sinceStart.from)} and ${when}, ${index.sinceStart.cuts} now ${index.sinceStart.cuts === 1 ? 'has' : 'have'} a lower list price and ${index.sinceStart.increases} a higher one.`,
    },
    {
      id: 'fact-output-ratio',
      text: `Writing costs more than reading: the middle model charges ${Number(extras.outputRatio.toFixed(1))} times as much for output tokens as for input tokens, across ${extras.models} models (${when}).`,
    },
    ...(extras.cheapestScored
      ? [
          {
            id: 'fact-cheapest-90',
            text: `The cheapest model with a PromptSpend capability score of 90 or more is ${extras.cheapestScored.model} from ${extras.cheapestScored.provider}, at ${usd(extras.cheapestScored.blended)} per million tokens (${when}).`,
          },
        ]
      : []),
  ];
}

const WIDTH = 420;
const HEIGHT = 250;
const LEFT = 44;
const RIGHT = 78;
const TOP = 24;
const BOTTOM = 36;

/**
 * The chart. On the page its colors come from the stylesheet, so it follows the
 * reader's theme; as a file for other sites it carries its own, on white.
 */
export function indexChartSvg(points: readonly IndexPoint[], mode: 'page' | 'file'): string {
  const right = WIDTH - RIGHT;
  const base = HEIGHT - BOTTOM;
  const step = niceStep(Math.max(...points.map((p) => Math.max(p.flagship, p.budget))));
  const top = Math.ceil(Math.max(...points.map((p) => p.flagship)) / step) * step;
  const x = (i: number): number =>
    points.length === 1 ? right : LEFT + (i / (points.length - 1)) * (right - LEFT);
  const y = (value: number): number => base - (value / top) * (base - TOP);

  const grid: string[] = [];
  for (let tick = 0; tick <= top + step / 1000; tick += step) {
    grid.push(
      `<line class="chart-grid" x1="${LEFT}" x2="${right}" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}"/><text class="chart-axis" x="${LEFT - 6}" y="${(y(tick) + 4).toFixed(1)}" text-anchor="end">$${Number(tick.toFixed(2))}</text>`,
    );
  }
  // Every month gets a dot; only as many labels as fit get words.
  const every = Math.ceil(points.length / 6);
  const months = points
    .map((p, i) =>
      (points.length - 1 - i) % every === 0
        ? `<text class="chart-axis" x="${x(i).toFixed(1)}" y="${base + 20}" text-anchor="middle">${MONTHS[Number(p.month.slice(5, 7)) - 1]}</text>`
        : '',
    )
    .join('');
  const line = (key: 'flagship' | 'budget', style: string, label: string): string => {
    const path = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`)
      .join(' ');
    const last = points.at(-1)!;
    const dots = points
      .map(
        (p, i) =>
          `<circle class="chart-dot ${style}" cx="${x(i).toFixed(1)}" cy="${y(p[key]).toFixed(1)}" r="3.5"/>`,
      )
      .join('');
    const labelY = y(last[key]);
    return `<path class="chart-line ${style}" d="${path}"/>${dots}<text class="chart-label" x="${right + 9}" y="${(labelY - 2).toFixed(1)}">${label}</text><text class="chart-label" x="${right + 9}" y="${(labelY + 12).toFixed(1)}">${usd(last[key])}</text>`;
  };
  const desc = `Dollars per million tokens at the end of each month. ${points
    .map((p) => `${monthName(p.month)}: flagship ${usd(p.flagship)}, budget ${usd(p.budget)}`)
    .join('. ')}.`;
  const latest = points.at(-1)!;
  const own =
    mode === 'file'
      ? '<style>text{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}.chart-grid{stroke:#d9dee8;stroke-width:1}.chart-axis{fill:#4d5870;font-size:11px}.chart-label{fill:#101828;font-size:12px;font-weight:600}.chart-line{fill:none;stroke-width:2.5;stroke-linejoin:round}.chart-dot{fill:#fff;stroke-width:2.5}.chart-input{stroke:#1d4ed8}.chart-output{stroke:#101828}.chart-line.chart-output{stroke-dasharray:7 4}.chart-title{fill:#101828;font-size:13px;font-weight:700}</style>'
      : '';
  const extra = mode === 'file' ? 40 : 0;
  const frame =
    mode === 'file'
      ? `<rect x="0" y="-26" width="${WIDTH}" height="${HEIGHT + extra}" fill="#fff"/><text class="chart-title" x="12" y="-6">${NAME}: $ per million tokens</text><text class="chart-axis" x="12" y="${HEIGHT + 4}">promptspend.com/price-index, ${formatDay(latest.asOf)}, CC BY 4.0</text>`
      : '';
  const box = mode === 'file' ? `0 -26 ${WIDTH} ${HEIGHT + extra}` : `0 0 ${WIDTH} ${HEIGHT}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg"${mode === 'page' ? ' class="chart"' : ` width="${WIDTH * 1.5}" height="${(HEIGHT + extra) * 1.5}"`} viewBox="${box}" role="img" aria-labelledby="index-title index-desc">` +
    `<title id="index-title">${NAME}, ${monthName(points[0]!.month)} to ${monthName(latest.month)}</title><desc id="index-desc">${escapeHtml(desc)}</desc>${own}${frame}` +
    `${grid.join('')}${line('flagship', 'chart-input', 'Flagship')}${line('budget', 'chart-output', 'Budget')}${months}</svg>`
  );
}

/** What `/data/price-index.json` holds. */
export function publishedPriceIndex(
  index: PriceIndex,
  extras: IndexExtras,
  siteUrl: string,
): Record<string, unknown> {
  return {
    schemaVersion: 1,
    name: NAME,
    page: `${siteUrl}${PRICE_INDEX_PATH}`,
    license: DATA_LICENSE.url,
    credit: DATA_LICENSE.credit,
    unit: 'US dollars per million tokens, three parts input to one part output, standard list price',
    facts: indexFacts(index, extras).map((fact) => ({
      ...fact,
      url: `${siteUrl}${PRICE_INDEX_PATH}#${fact.id}`,
    })),
    ...index,
  };
}

/** A snippet with a button that copies it. The button appears only once its script has loaded. */
export function copyBlock(id: string, label: string, text: string): string {
  return `<div class="copy"><pre tabindex="0"><code id="${id}">${escapeHtml(text)}</code></pre><button type="button" class="copy-btn" data-copy="${id}" hidden>${escapeHtml(label)}</button></div>`;
}

export function renderPriceIndexPage(
  index: PriceIndex,
  extras: IndexExtras,
  lastmod: string,
  copyScript: string | undefined,
  ctx: RenderContext,
): string {
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Price index', path: null },
  ];
  const now = index.points.at(-1)!;
  const before = index.points.at(-2);
  const file = (path: string, label: string): string =>
    `<a href="${escapeHtml(href(ctx, `/${path}`))}">${label}</a>`;
  const model = (id: string, name: string): string => {
    const path = extras.modelPaths[id];
    return path ? `<a href="${escapeHtml(href(ctx, path))}">${escapeHtml(name)}</a>` : escapeHtml(name);
  };
  const page = absolute(ctx, PRICE_INDEX_PATH);
  const trend = before
    ? `${changeWords(before.flagship, now.flagship)} from ${usd(before.flagship)} at the end of ${monthName(before.month)}`
    : 'the first month on record';
  const facts = indexFacts(index, extras);
  const why = whyItMoved(index);
  const restated = restatements(index.points);
  const peakPriced = [
    ...new Map([...now.flagships, ...now.budgets].map((member) => [member.modelId, member])).values(),
  ].flatMap((member) => {
    const off = extras.offPeak[member.modelId];
    return off === undefined
      ? []
      : [`${member.model} is shown at its peak-hour price. It costs ${off}% less at other times.`];
  });

  const moveRows = (moves: readonly IndexMove[]): string =>
    moves
      .slice(0, MOVES_SHOWN)
      .map(
        (m) =>
          `              <tr><td>${model(m.modelId, m.model)}<br /><span class="small muted">${escapeHtml(m.provider)}</span></td><td class="num">${usd(m.from)}</td><td class="num">${usd(m.to)}</td><td class="num"><span class="tag ${m.change < 0 ? 'tag-down' : 'tag-up'}">${m.change < 0 ? '-' : '+'}${formatPercent(Math.abs(m.change))}</span></td></tr>`,
      )
      .join('\n');
  const { moves } = index;
  const anyMoves = moves.cuts.length + moves.increases.length > 0;
  const quiet =
    moves.month === now.month
      ? ''
      : `No model already on sale has changed its list price in ${monthName(now.month)} so far. `;
  const movesSection = anyMoves
    ? `<p>${quiet}These are the largest list price changes in ${monthName(moves.month)}, for models on sale before and after.</p>
        <div class="tablewrap" tabindex="0">
          <table class="data-table">
            <caption class="cap">Largest price changes in ${monthName(moves.month)}, dollars per million tokens</caption>
            <thead><tr><th scope="col">Model</th><th scope="col" class="num">Before</th><th scope="col" class="num">After</th><th scope="col" class="num">Change</th></tr></thead>
            <tbody>
${[moveRows(moves.increases), moveRows(moves.cuts)].filter(Boolean).join('\n')}
            </tbody>
          </table>
        </div>`
    : '<p>No model on record has changed its list price yet.</p>';

  const members = now.flagships
    .map((top) => {
      const low = now.budgets.find((row) => row.providerId === top.providerId);
      return `              <tr><th scope="row">${escapeHtml(top.provider)}</th><td>${model(top.modelId, top.model)}</td><td class="num">${rateFigure(Number(top.blended.toFixed(2)))}</td><td>${low ? model(low.modelId, low.model) : ''}</td><td class="num">${low ? rateFigure(Number(low.blended.toFixed(2))) : ''}</td></tr>`;
    })
    .join('\n');

  const cite = `PromptSpend, "${NAME}", ${formatDay(now.asOf)}, ${page} (${DATA_LICENSE.name})`;
  const embed = `<a href="${page}" rel="nofollow"><img src="${absolute(ctx, `/${PRICE_INDEX_CHART}`)}" alt="${NAME} by PromptSpend" width="630" height="435" style="max-width:100%;height:auto"></a>`;

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${NAME}</h1>
        <section class="card answer" aria-label="This month’s figure">
          <p class="big index-figure">${usd(now.flagship)}</p>
          <p class="answer-text">
            The middle price of a flagship AI model in ${monthName(now.month)}, per million tokens: ${trend}.
            A budget model costs ${usd(now.budget)}.
          </p>
          <p class="answer-next"><a href="#cite">Cite this</a><a href="#facts">Facts to quote</a><a href="#data">Download the data</a></p>
        </section>
        <p class="note">As of ${formatDay(now.asOf)}. The newest month is still open, so its figure can move until the month ends.</p>${
          why
            ? `
        <p id="why">${escapeHtml(why)}</p>`
            : ''
        }

        <h2 id="chart">Month by month</h2>
        <div class="card chart-card">${indexChartSvg(index.points, 'page')}</div>
        <div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">Middle price at the end of each month, dollars per million tokens</caption>
            <thead><tr><th scope="col">Month</th><th scope="col" class="num">Flagship</th><th scope="col" class="num">Budget</th></tr></thead>
            <tbody>
${[...index.points]
  .reverse()
  .map(
    (p) =>
      `              <tr><td>${monthName(p.month)}${p === now ? ' (so far)' : ''}</td><td class="num">${usd(p.flagship)}</td><td class="num">${usd(p.budget)}</td></tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>${
          restated.length > 0
            ? `
        <p class="note" id="restated">${escapeHtml(restated.join(' '))}</p>`
            : ''
        }

        <h2 id="facts">Facts to quote</h2>
        <p>Each fact has its own address and is worked out again every morning. Quote the date with the number.</p>
        <ul class="facts">
${facts
  .map(
    (fact) =>
      `          <li class="fact" id="${fact.id}"><p>${escapeHtml(fact.text)}</p><p class="src"><a href="#${fact.id}" aria-label="Link to this fact: ${escapeHtml(fact.id.replace('fact-', '').replace(/-/g, ' '))}">Link to this fact</a></p></li>`,
  )
  .join('\n')}
        </ul>

        <h2 id="changes">Largest price changes</h2>
        ${movesSection}
        <p><a href="${escapeHtml(href(ctx, '/changes/'))}">See every recorded change, by day</a>.</p>

        <h2 id="method">How this is calculated</h2>
        <ul>
          <li>We follow the same ${index.panel.length} labs every month: the ones we have tracked since ${formatDay(index.sinceStart.from)}. Labs we added later are left out, so adding a lab cannot move the index.</li>
          <li>Each lab’s flagship is its current model with the highest capability score. Its budget model is its cheapest current model that has a score.</li>
          <li>Each price blends three parts input with one part output, at the standard list price. Short-term intro prices, batch and caching discounts are not used.</li>
          <li>The index is the median: half the labs charge more and half charge less.</li>
          <li>If we find that we recorded a price wrongly, we correct the past months too, and say so under the table of months.</li>
        </ul>
        <p>
          Two limits to know. The score is our rough estimate, not a benchmark, and we have changed how we score models
          since August, which can change which model stands for a lab. A lab whose cheaper models had no score yet can
          also look dear in the budget line for a month or two. And ${index.panel.length} labs is a small group, so one new
          model can move the middle.
        </p>
        <div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">The models behind the ${monthName(now.month)} figures, dollars per million tokens</caption>
            <thead><tr><th scope="col">Lab</th><th scope="col">Flagship</th><th scope="col" class="num">Price</th><th scope="col">Budget model</th><th scope="col" class="num">Price</th></tr></thead>
            <tbody>
${members}
            </tbody>
          </table>
        </div>${
          peakPriced.length > 0
            ? `
        <p class="note">${escapeHtml(peakPriced.join(' '))}</p>`
            : ''
        }

        <h2 id="cite">Cite this</h2>
        <p>
          The index is free to use, including in commercial work, under
          <a href="${DATA_LICENSE.url}" rel="license">${DATA_LICENSE.name}</a>. Credit PromptSpend and link to this page.
        </p>
        ${copyBlock('cite-text', 'Copy citation', cite)}
        <h3 id="embed">Put the chart on your page</h3>
        <p>The picture updates itself every morning and links back here.</p>
        ${copyBlock('embed-code', 'Copy embed code', embed)}

        <h2 id="data">Download the data</h2>
        <ul>
          <li>${file(PRICE_INDEX_CSV, 'price-index.csv')}: one row a month, for a spreadsheet.</li>
          <li>${file(PRICE_INDEX_JSON, 'price-index.json')}: the same, with the models behind each figure and the facts above.</li>
          <li>${file(PRICE_INDEX_CHART, 'chart.svg')}: the chart as a picture.</li>
          <li><a href="${escapeHtml(href(ctx, '/data/'))}">Open data</a>: every price and every recorded change.</li>
        </ul>
      </main>`;

  const description = `A flagship AI model costs ${usd(now.flagship)} per million tokens in ${monthName(now.month)}, ${before ? changeWords(before.flagship, now.flagship) : 'the first month'} on the month before. Free chart, data and citation.`;
  return layout(ctx, {
    pageType: 'data',
    path: PRICE_INDEX_PATH,
    title: `${NAME}: what AI models cost, month by month`,
    description,
    ...(copyScript ? { scripts: [copyScript] } : {}),
    graph: [
      breadcrumbLd(ctx, crumbs, PRICE_INDEX_PATH),
      { '@type': 'WebPage', name: NAME, url: page, description, dateModified: lastmod },
      {
        '@type': 'Dataset',
        name: NAME,
        description: `The median list price of a flagship and of a budget language model API across ${index.panel.length} labs, at the end of each month since ${monthName(index.points[0]!.month)}.`,
        url: page,
        creator: { '@type': 'Organization', name: 'PromptSpend', url: absolute(ctx, '/') },
        license: DATA_LICENSE.url,
        isAccessibleForFree: true,
        dateModified: lastmod,
        temporalCoverage: `${index.points[0]!.asOf}/..`,
        distribution: [
          {
            '@type': 'DataDownload',
            encodingFormat: 'text/csv',
            contentUrl: absolute(ctx, `/${PRICE_INDEX_CSV}`),
          },
          {
            '@type': 'DataDownload',
            encodingFormat: 'application/json',
            contentUrl: absolute(ctx, `/${PRICE_INDEX_JSON}`),
          },
        ],
      },
    ],
    body,
  });
}
