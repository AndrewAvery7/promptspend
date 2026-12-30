/**
 * Two short lists read by hand and shown beside the catalog's own prices:
 * other companies that sell the same model (`data/hosts.json`) and embedding
 * models (`data/embeddings.json`). A row without a source, or read too long
 * ago, is not shown at all.
 */
import { formatDay, formatListPrice } from '../engine/format';
import { effectivePricing } from '../engine/cost';
import type { Model, PricingCatalog } from '../pricing/types';
import { escapeHtml } from './render';

export interface HostRow {
  modelId: string;
  /** The dated build this row is for, where the host sells more than one or not the maker's own. */
  build?: string;
  region: string;
  /** A sentence for under the table. */
  note?: string;
  input: number;
  output: number;
}

export interface HostList {
  hosts: { name: string; url: string; readOn: string; rows: HostRow[] }[];
  /** Our price for each model on the day its hosts were read: input, output. */
  maker: Record<string, [number, number]>;
  /** The build the maker itself serves, for each model whose rows name one. */
  makerBuild?: Record<string, string>;
}

export interface EmbeddingList {
  readOn: string;
  models: { name: string; vendor: string; input: number; url: string }[];
}

/** Reading the pages again is due after this many days, and the build says so. */
export const REREAD_DAYS = 45;
/** After this many, the prices are too old to print. */
export const HIDE_DAYS = 90;

export const ageInDays = (readOn: string, asOf: Date): number =>
  Math.floor((asOf.getTime() - Date.parse(readOn)) / 86_400_000);

const isPrice = (value: unknown): boolean => typeof value === 'number' && value > 0;
const isDay = (value: unknown): boolean => /^20\d\d-\d\d-\d\d$/.test(String(value));

export function assertHosts(value: unknown): asserts value is HostList {
  const { hosts, maker, makerBuild } = value as Partial<HostList>;
  if (!hosts?.length || !maker) throw new Error('hosts.json: needs hosts and maker prices');
  for (const host of hosts) {
    if (!host.name || !host.url?.startsWith('https://') || !isDay(host.readOn) || !host.rows?.length)
      throw new Error(
        `hosts.json: ${host.name ?? 'a host'} needs a name, an https address, a readOn date and rows`,
      );
    for (const row of host.rows)
      if (!row.region || !isPrice(row.input) || !isPrice(row.output) || !maker[row.modelId]?.every(isPrice))
        throw new Error(`hosts.json: ${host.name}, ${row.modelId} is missing a field or the maker's price`);
  }
  // One host selling a model by build means every row has to say which build it is.
  for (const { modelId, build } of hosts.flatMap(({ rows }) => rows))
    if (!build !== !makerBuild?.[modelId])
      throw new Error(`hosts.json: ${modelId} needs a build on every row, and one in makerBuild`);
}

export function assertEmbeddings(value: unknown): asserts value is EmbeddingList {
  const { readOn, models } = value as Partial<EmbeddingList>;
  if (!isDay(readOn) || !models?.length) throw new Error('embeddings.json: needs a readOn date and models');
  for (const model of models)
    if (!model.name || !model.vendor || !isPrice(model.input) || !model.url?.startsWith('https://'))
      throw new Error(`embeddings.json: ${model.name ?? 'a model'} is missing a field`);
}

const sameAsRead = (model: Model, maker: [number, number], asOf: Date): boolean => {
  const { input, output } = effectivePricing(model.pricing, asOf);
  return input === maker[0] && output === maker[1];
};

/** What a person should look at before these lists stop being shown. */
export function otherPriceWarnings(
  hosts: HostList,
  embeddings: EmbeddingList,
  catalog: PricingCatalog,
  asOf: Date,
): string[] {
  const models = new Map(catalog.models.map((model) => [model.id, model]));
  const old = (name: string, readOn: string): string[] =>
    ageInDays(readOn, asOf) > REREAD_DAYS ? [`${name}: last read ${ageInDays(readOn, asOf)} days ago`] : [];
  return [
    ...hosts.hosts.flatMap((host) => old(`${host.name} prices`, host.readOn)),
    ...old('embedding prices', embeddings.readOn),
    ...Object.entries(hosts.maker).flatMap(([id, maker]) => {
      const model = models.get(id);
      if (model?.status !== 'current') return [`hosts.json: ${id} is no longer a current model`];
      return sameAsRead(model, maker, asOf)
        ? []
        : [`hosts.json: ${id} changed price since its hosts were read, so its table is hidden`];
    }),
  ];
}

/** "Same", "+10%", or both when input and output differ. */
export function againstMaker(row: HostRow, [input, output]: [number, number]): string {
  const gap = (price: number, maker: number): string => {
    const percent = Math.round((price / maker - 1) * 100);
    return percent === 0 ? 'same' : `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
  };
  const [ins, outs] = [gap(row.input, input), gap(row.output, output)];
  if (ins === outs) return ins === 'same' ? 'Same' : ins;
  return `Input ${ins}, output ${outs}`;
}

/** "Where to buy it" for one model's page, or nothing. */
export function whereToBuyHtml(
  model: Model,
  makerName: string,
  hosts: HostList | undefined,
  asOf: Date,
): string {
  const maker = hosts?.maker[model.id];
  if (!hosts || !maker || !sameAsRead(model, maker, asOf)) return '';
  const rows = hosts.hosts
    .filter((host) => ageInDays(host.readOn, asOf) <= HIDE_DAYS)
    .flatMap((host) => host.rows.filter((row) => row.modelId === model.id).map((row) => ({ host, row })));
  if (rows.length === 0) return '';
  const build = hosts.makerBuild?.[model.id];
  const which = (row: HostRow): string =>
    row.build === undefined
      ? row.region
      : `Build ${row.build}${row.build === build ? ', the current one' : ''}. ${row.region}`;
  const offPeak = model.pricing.rateOptions?.find(({ label }) => label === 'Off-peak');
  const oldest = rows.map(({ host }) => host.readOn).sort()[0]!;
  return `        <h2 id="where-to-buy">Where to buy it</h2>
        <p>The price above is ${escapeHtml(makerName)}&rsquo;s own. These companies sell ${escapeHtml(model.displayName)} too, on demand and billed through your account with them.</p>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per 1M tokens, before any discount. Checked ${escapeHtml(formatDay(oldest))}</caption>
            <thead><tr><th>Sold by</th><th class="num">Input</th><th class="num">Output</th><th class="num">Difference</th></tr></thead>
            <tbody>
${rows
  .map(
    ({ host, row }) =>
      `              <tr><td><a href="${escapeHtml(host.url)}" rel="nofollow noopener">${escapeHtml(host.name)}</a><br><span class="muted small">${escapeHtml(which(row))}</span></td><td class="num">${escapeHtml(formatListPrice(row.input))}</td><td class="num">${escapeHtml(formatListPrice(row.output))}</td><td class="num">${againstMaker(row, maker).replace(', ', '<br>')}</td></tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>
${
  offPeak?.multiplier === undefined
    ? ''
    : `        <p class="muted small">The difference is from ${escapeHtml(makerName)}&rsquo;s peak price. ${escapeHtml(makerName)} charges ${escapeHtml(formatListPrice(maker[0] * offPeak.multiplier))} and ${escapeHtml(formatListPrice(maker[1] * offPeak.multiplier))} off-peak: ${escapeHtml(offPeak.when.charAt(0).toLowerCase() + offPeak.when.slice(1))}</p>\n`
}${build === undefined ? '' : `        <p class="muted small">${escapeHtml(makerName)} itself now runs build ${escapeHtml(build)}. An older build is the same model before its latest update, so its answers can differ.</p>\n`}${rows.some(({ row }) => row.note) ? `        <p class="muted small">${[...new Set(rows.flatMap(({ row }) => (row.note ? [escapeHtml(row.note)] : [])))].join(' ')}</p>\n` : ''}        <p class="muted small">Not every company that sells this model is here. Caching, batch and long prompts can be priced differently: check the linked page.</p>
`;
}

/** The size of the worked example: ten million tokens, a few thousand long documents. */
const EXAMPLE_TOKENS = 10_000_000;

/** What indexing the documents costs, for the document-search page, or nothing. */
export function embeddingsHtml(
  list: EmbeddingList | undefined,
  asOf: Date,
  rerankingUrl = '/reranking/',
): string {
  if (!list || ageInDays(list.readOn, asOf) > HIDE_DAYS) return '';
  return `        <h2 id="embeddings">What indexing your documents costs</h2>
        <p>An embedding model reads every document once to make it searchable, and each question once. It bills only for what it reads. For most projects this is a small part of the total.</p>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">Embedding models, cheapest first. Read on each vendor&rsquo;s page on ${escapeHtml(formatDay(list.readOn))}</caption>
            <thead><tr><th>Model</th><th>Vendor</th><th class="num">Per 1M tokens</th><th class="num">To index 10M tokens</th></tr></thead>
            <tbody>
${[...list.models]
  .sort((a, b) => a.input - b.input)
  .map(
    (model) =>
      `              <tr><td><a href="${escapeHtml(model.url)}" rel="nofollow noopener">${escapeHtml(model.name)}</a></td><td>${escapeHtml(model.vendor)}</td><td class="num">${escapeHtml(formatListPrice(model.input))}</td><td class="num">${escapeHtml(formatListPrice((model.input * EXAMPLE_TOKENS) / 1_000_000))}</td></tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>
        <p class="note">Storing the index is extra, and we do not track that price yet. Putting the best results first is extra too: see <a href="${escapeHtml(rerankingUrl)}">re-ranking prices</a>. Changing the embedding model later means indexing everything again.</p>
`;
}
