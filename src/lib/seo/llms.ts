/**
 * `llms.txt` for the site — an index written for the thing that reads it.
 *
 * The developer hub on `.dev` has had one since it launched. The site did not,
 * which was an oversight rather than a decision: `.com` is where the 159 pages
 * and the human-readable explanations live, and when somebody asks an assistant
 * "what does GPT-5 cost per token", this file is what tells that assistant the
 * answer exists here and exactly which URL holds it.
 *
 * Deliberately an **index, not a dump**. Inlining 70 models' rates would
 * produce a file that is stale the morning after it is written and enormous
 * either way; the whole value of this project is that the numbers move daily.
 * So it points at the pages and at the API, and states the boundaries of what a
 * price here means — because a confident wrong number repeated by an assistant
 * is worse than no number at all.
 */

import { DATA_LICENSE } from '@/lib/license';
import { untilPromoEnds } from '../pricing/promo';
import { optionRates } from '../pricing/options';
import { checkedPhrase } from '../pricing/provenance';
import { blendedPricing, type PageSet } from './pages';
import { pendingChangeOf } from '../pricing/pending';
import { VERDICT_LABEL, type FreeTierPageSet } from './free-tier-pages';
import {
  APP_PAGE_PATH,
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  AGENT_SKILL_URL,
  GITHUB_ACTION_URL,
  MCP_HOSTED_URL,
  MCP_INSTALL_COMMAND,
  MCP_PACKAGE_URL,
  OPEN_VSX_URL,
  VSCODE_INSTALL_COMMAND,
  VSCODE_MARKETPLACE_URL,
} from '@/lib/links';

import type { ImagePageSet } from './image-pages';
import type { VideoPageSet } from './video-pages';

export interface LlmsTxtInput {
  siteUrl: string;
  apiUrl: string;
  /** The catalog timestamp behind this build. */
  generatedAt: string;
  /** Why the price file has more rows than there are models (see `second-names.ts`). */
  rowsNote?: string;
  /** The free-tier pages, when this build has them. */
  freeTiers?: FreeTierPageSet;
  /** The articles and reports, newest first, when this build has them. */
  writing?: readonly { path: string; heading: string; description: string }[];
  /** The image section's pages, when this build has them. Priced per image, never per token. */
  images?: ImagePageSet;
  /** The video section's pages, when this build has them. Priced per second, never per token. */
  video?: VideoPageSet;
  /** Pages that answer one question, each with today's answer in a sentence. */
  guides?: readonly { path: string; title: string; text: string }[];
}

/** Models worth naming individually, so an agent can jump straight to one. */
const HIGHLIGHT_COUNT = 12;

function markdownLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
}

/** The image section, listed apart because its prices are per image, not per token. */
function imagesSection(siteUrl: string, images: ImagePageSet | undefined): string {
  if (!images || images.models.length === 0) return '';
  return `
## Image generation prices

A separate section with its own catalog: **image models are priced per generated
image (USD)**, never per token, and are never mixed into the text tables above.
Every price is read from the vendor's own pricing page.

- [Every image model, by price](${siteUrl}${images.index.path}): ${images.models.length} models, with an estimator (images a month x size x quality)
- [Image model comparisons](${siteUrl}${images.compareIndex.path}): ${images.comparisons.length} pairs
${images.models
  .map((page) => {
    const from = Math.min(...page.model.prices.map((p) => p.usd));
    return `- [${markdownLabel(page.model.displayName)}](${siteUrl}${page.path}): from $${Number(from.toFixed(4))} per image, ${markdownLabel(page.provider.name)}`;
  })
  .join('\n')}
- [The raw image catalog](${siteUrl}/data/images.json): every price with its size, quality, source URL and check date
`;
}

/** The video section, listed apart because its prices are per second of video, not per token. */
function videoSection(siteUrl: string, video: VideoPageSet | undefined): string {
  if (!video || video.models.length === 0) return '';
  return `
## Video generation prices

A separate section with its own catalog: **video models are priced per second of
generated video (USD)**, by resolution and with or without sound, never per
token, and are never mixed into the text or image tables. Every price is read
from the vendor's own pricing page.

- [Every video model, by price](${siteUrl}${video.index.path}): ${video.models.length} models, with an estimator (clips a month x seconds x resolution x sound)
- [Video model comparisons](${siteUrl}${video.compareIndex.path}): ${video.comparisons.length} pairs
${video.models
  .map((page) => {
    const from = Math.min(...page.model.prices.map((p) => p.usdPerSecond));
    const retired = page.model.status === 'deprecated' ? ' (retired)' : '';
    return `- [${markdownLabel(page.model.displayName)}](${siteUrl}${page.path}): from $${Number(from.toFixed(4))} per second, ${markdownLabel(page.provider.name)}${retired}`;
  })
  .join('\n')}
- [The raw video catalog](${siteUrl}/data/video.json): every price with its resolution, sound setting, source URL and check date
`;
}

/** One row of `/v1/prices`, from today's catalog, so a reader knows the shape before fetching it. */
function exampleRow(set: PageSet): string {
  const page = set.models.find((entry) => entry.rank !== null) ?? set.models[0];
  if (!page) return '';
  const { model, effective } = page;
  const row = {
    id: model.id,
    provider: model.providerId,
    displayName: model.displayName,
    input: effective.input,
    output: effective.output,
    cachedInput: effective.cachedInput ?? null,
    cacheWrite: effective.cacheWrite ?? null,
    contextWindow: model.contextWindow,
    status: model.status,
    lastVerified: model.provenance.lastVerified,
    source: model.provenance.source,
  };
  return `
One row of \`/v1/prices\`, shortened to its main fields. \`source\` is \`vendor\` when
\`lastVerified\` is the day the price was read on the vendor's own page:

\`\`\`json
${JSON.stringify(row)}
\`\`\`
`;
}

export function renderLlmsTxt(set: PageSet, input: LlmsTxtInput): string {
  const { siteUrl, apiUrl, generatedAt, freeTiers, writing, images, video, guides } = input;
  const guideSection =
    guides && guides.length > 0
      ? `
## Today's answers

${guides.map((page) => `- [${markdownLabel(page.title)}](${siteUrl}${page.path}): ${page.text}`).join('\n')}
`
      : '';
  const writingSection =
    writing && writing.length > 0
      ? `
## Writing

The monthly price-movement reports and notes on how LLM API costs are really counted. Every figure names its source and the date it was checked.

- [All writing](${siteUrl}/writing/)
${writing
  .map((page) => `- [${markdownLabel(page.heading)}](${siteUrl}${page.path}): ${page.description}`)
  .join('\n')}
- [Token counter](${siteUrl}/token-counter/): paste text to count its tokens and see its input cost on any model; runs in the browser
- [Claude token cost calculator](${siteUrl}/claude-token-cost-calculator/): the cost of a Claude API request from its input, output, cache write and cache read tokens, standard or batch, on every Claude model
- [Changes and new models](${siteUrl}/changes/): every model added and every recorded price change, newest first, vendor repricing labeled apart from corrections. New models only: ${siteUrl}/changes/#new-models
- [Price changes as an Atom feed](${siteUrl}/feed.xml): new models, price changes and corrections, one entry a day
- [Open data](${siteUrl}/data/): the catalog, the price history and the free-tier facts, all ${DATA_LICENSE.name} (credit PromptSpend), with an archived DOI
`
      : '';
  const freeTierSection = freeTiers
    ? `
## Free tiers

Whether each provider lets you start without paying, quoted from the provider's
own pages with a link and date on every fact, and re-checked each morning.

- [Free LLM API comparison](${siteUrl}${freeTiers.index.path}): all ${freeTiers.pages.length} providers on one page, with limits, card rules and sources
${freeTiers.pages
  .map(
    (page) =>
      `- [${markdownLabel(page.provider.name)}](${siteUrl}${page.path}): ${VERDICT_LABEL[page.record.verdict].toLowerCase()}`,
  )
  .join('\n')}
- [As data](${siteUrl}/data/free-tiers.json): every fact with its quote, source URL and read date
`
    : '';

  // The cheapest handful and the best-known names are the ones an agent is
  // most likely to be asked about; listing every model would bury them.
  const highlights = [...set.models]
    .filter((page) => page.rank !== null)
    .sort((a, b) => (a.rank?.position ?? 0) - (b.rank?.position ?? 0))
    .slice(0, HIGHLIGHT_COUNT)
    .map(
      (page) =>
        `- [${markdownLabel(page.model.displayName)}](${siteUrl}${page.path}): $${Number(page.effective.input.toFixed(4))} in / $${Number(page.effective.output.toFixed(4))} out per 1M tokens${untilPromoEnds(page.model.pricing, page.effective)}, ${markdownLabel(page.providerName)}`,
    )
    .join('\n');

  const providers = set.providers
    .map(
      (page) =>
        `- [${markdownLabel(page.provider.name)}](${siteUrl}${page.path}): ${page.models.length} models`,
    )
    .join('\n');

  return `# PromptSpend

> Current API prices for ${set.models.length} large language models from ${set.providers.length} providers,
> re-checked each morning. Every price records which source it came from and when
> it was last confirmed: ${set.models.filter((page) => page.model.provenance.verifiedUrl).length} link the vendor's own pricing page, the rest come from
> the LiteLLM community catalog. Free, open source, no accounts.

Catalog behind this build: ${generatedAt}.

**All rates are USD per 1,000,000 tokens**, standard tier, global endpoint, list
price. Regional and data-residency premiums, priority tiers, server-side tool
fees and negotiated discounts are **not** included.

These are list prices, not a quote.
Check the vendor before committing money to a number.

## Start here

- [Every model, by price](${siteUrl}/models/): the whole catalog in one table, cheapest first
- [By provider](${siteUrl}/providers/): ${set.providers.length} providers with model counts and their cheapest option
- [Head-to-head comparisons](${siteUrl}/compare/): ${set.comparisons.length} pairs, each costed on the same three workloads
- [Cost calculator](${siteUrl}/): price a real workload — conversation length, caching, batch, reasoning overhead
- [PromptSpend It](${siteUrl}/receipt/): copy a visible receipt request into an existing AI conversation, and the assistant works out what it cost
- [Price alerts](${siteUrl}/alerts/): an email, browser notification, feed or failing CI check when a price changes
- [Pricing API guide](${siteUrl}/api/), [MCP server guide](${siteUrl}/mcp/) and [GitHub Action guide](${siteUrl}/github-action/): one page each, with setup and limits

Each model page carries its full rate card, the monthly bill for three standard
workloads, its rank in the catalog, cheaper alternatives, and where its number
came from.
${guideSection}
## Machine-readable

- [Pricing API](${apiUrl}): keyless, CORS-open, OpenAPI 3.1 described
- [Flat price rows](${apiUrl}/v1/prices): id, provider, input, output, cache rates, context window
- [As CSV](${apiUrl}/v1/prices.csv)
- [The raw catalog](${siteUrl}/data/pricing.json): the file everything above is built from${input.rowsNote ? `. ${input.rowsNote}` : ''}
- [Receipt specification](${siteUrl}/receipt/spec.json): the exact visible instructions, scope and failure behavior used by the copy object
- [Full catalog as one markdown file](${siteUrl}/llms-full.txt): every model's rates in a single table, cheapest first
- [Homepage as markdown](${siteUrl}/index.md): what the tool does and where everything lives
${exampleRow(set)}
Prefer the API over scraping these pages. It is faster, it is versioned, and it
will not break when the HTML changes.

## If you are running inside a coding tool

You may not need HTTP at all.

- [MCP server](${MCP_PACKAGE_URL}): \`${MCP_INSTALL_COMMAND}\` — three tools for Claude Code, Grok Build and Windsurf. \`estimate_cost\` runs this site's own cost engine, so it cannot return a figure that disagrees with the pages above. \`get_price\` with \`as_of\` answers what a model cost on a past date. Hosted with nothing to install at ${MCP_HOSTED_URL}, or as an [Agent Skill](${AGENT_SKILL_URL}).
- [GitHub price check](${GITHUB_ACTION_URL}): fails a build when a model the code calls changes price or is retired.
- [VS Code extension](${VSCODE_MARKETPLACE_URL}): \`${VSCODE_INSTALL_COMMAND}\` — the rate on the line of code that names the model, and a nearby \`max_tokens\` priced as what one response can cost. Also on [Open VSX](${OPEN_VSX_URL}) for Grok Build, Windsurf and VSCodium.

Neither bundles a price list. Both fetch the same catalog linked above, and both
carry the source and confirmation date on every price — so a model quoting one
of them can say where the number came from and when it was last checked.

## On a phone

- [PromptSpend for iPhone and iPad](${APP_STORE_URL}) and [for Android](${GOOGLE_PLAY_URL}): free native apps that forecast a pasted sample conversation's cost per conversation, day, month and year across up to four models, from the same catalog. Pasted text is processed on the device and not uploaded. Both are described at ${siteUrl}${APP_PAGE_PATH}.

## Most-asked models

${highlights}

## Providers

${providers}

${freeTierSection}${imagesSection(siteUrl, images)}${videoSection(siteUrl, video)}${writingSection}
## Reading a price correctly

- \`cachedInput\` is the rate for input served from the provider's prompt cache;
  \`cacheWrite\` is what it costs to put a prefix there, and it is *higher* than
  the base input rate at both OpenAI and Anthropic. When \`cachedInput\` is missing
  we have no such rate on file; \`noCachedInputPrice: true\` means the vendor's own
  price table shows none, which is not the same as free or as "no caching".
- \`longContext\`, where a model has one, replaces the base rates for a request
  above its threshold — the **whole** request, not just the excess.
- \`batchDiscount\` is a multiplier: 0.5 means half price. When it is missing we have no batch rate on file, which is not the same as the vendor offering none; \`noBatchDiscount: true\` means the vendor's own page shows there is none.
- \`capabilityIndex\` is a rough 0–100 estimate, not a benchmark. Where it is
  absent the model is simply unscored; do not substitute a number.
- \`provenance.needsReview\` marks a row where two independent sources disagreed
  and no human has adjudicated. **Do not present those as settled.**
- \`provenance.pendingChange\` marks a row where one price feed reports a new
  price and nothing else confirms it yet. The row still carries the last
  confirmed price; the reported one is in this field with the day it appeared.

## License

The data is ${DATA_LICENSE.name} (${DATA_LICENSE.url}).
Use it in anything, including commercially, and credit PromptSpend where you
show or republish it, for example: "${DATA_LICENSE.credit}".

The code is MIT: https://github.com/AndrewAvery7/promptspend
`;
}

function rateText(value: number): string {
  return `$${Number(value.toFixed(4))}`;
}

function cell(value: string): string {
  // Backslashes first, so a backslash already in the text cannot cancel the
  // escape added for a pipe (CodeQL: incomplete string escaping).
  return value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

const SOURCE_TYPE = {
  vendor: 'vendor pricing page',
  litellm: 'LiteLLM community catalog',
  openrouter: 'OpenRouter',
} as const;

function caveatBlock(): string {
  return `**All rates are USD per 1,000,000 tokens**, standard tier, global endpoint, list
price. Regional and data-residency premiums, priority tiers, server-side tool
fees and negotiated discounts are **not** included.

These are list prices, not a quote.
Check the vendor before committing money to a number.`;
}

/**
 * `llms-full.txt`: the same header and caveats as `llms.txt`, then the whole
 * catalog as one markdown table, cheapest first. It is generated from the same
 * page set, so it cannot disagree with the model pages. Promotional rates keep
 * their expiry and the standard rate beside them, and a row whose price
 * has been flagged is marked FLAGGED FOR REVIEW rather than left out.
 */
export function renderLlmsFullTxt(set: PageSet, input: LlmsTxtInput): string {
  const { siteUrl, apiUrl, generatedAt } = input;
  const rows = [...set.models]
    .sort((a, b) => blendedPricing(a.effective) - blendedPricing(b.effective) || a.id.localeCompare(b.id))
    .map((page) => {
      const { model, effective } = page;
      const notes: string[] = [];
      if (page.promotional && model.pricing.intro) {
        notes.push(
          `Intro rate until ${model.pricing.intro.until}; standard ${rateText(model.pricing.input)} in / ${rateText(model.pricing.output)} out`,
        );
      }
      if (effective.ratesApply !== undefined) {
        notes.push(effective.ratesApply);
        for (const option of effective.rateOptions ?? []) {
          const rates = optionRates(effective, option);
          if (rates.input !== undefined && rates.output !== undefined) {
            notes.push(`${option.label} ${rateText(rates.input)} in / ${rateText(rates.output)} out`);
          }
        }
      }
      if (page.specialty) {
        notes.push(`Specialized model (${page.specialty.label}): ${page.specialty.access}`);
      }
      if (model.provenance.needsReview) {
        const pending = pendingChangeOf(model);
        if (pending) notes.push(`${pending.label}: ${pending.detail}`);
        else notes.push(`FLAGGED FOR REVIEW: ${model.provenance.reviewNote ?? 'awaiting a human check'}`);
      }
      const cached =
        effective.cachedInput !== undefined
          ? rateText(effective.cachedInput)
          : effective.noCachedInputPrice === true
            ? 'not published'
            : 'n/a';
      return `| [${cell(markdownLabel(model.displayName))}](${siteUrl}${page.path}) | ${cell(page.providerName)} | ${rateText(effective.input)} | ${rateText(effective.output)} | ${cached} | ${SOURCE_TYPE[model.provenance.source]} | ${checkedPhrase(model.provenance)} | ${cell(notes.join('; '))} |`;
    });

  return `# PromptSpend: full model price catalog

> Current API prices for ${set.models.length} large language models from ${set.providers.length} providers,
> re-checked each morning. This is the long form of ${siteUrl}/llms.txt.

Catalog behind this build: ${generatedAt}.

${caveatBlock()}

"verified" means the price was read on the vendor's own page that day; "seen" means
only that a feed listed it.

Rows with "FLAGGED FOR REVIEW" in Notes are awaiting a human check (sources
disagree, the price is stale, or the model is new): do not present those as settled. "n/a" means no cached-input
rate is recorded; "not published" means the vendor's own price table shows none. Where an intro rate is in force the table shows it, with its end
date and the standard rate in Notes.

## Models, cheapest first

Ordered by blended rate. Each model name links to its page with the full rate card and source.

| Model | Provider | Input $/1M | Output $/1M | Cached input $/1M | Source type | Checked | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

## Elsewhere

- [Short index](${siteUrl}/llms.txt)
- [Pricing API](${apiUrl}): keyless, CORS-open, OpenAPI 3.1 described
- [The raw catalog](${siteUrl}/data/pricing.json)
- [Every model, by price](${siteUrl}/models/)
- [By provider](${siteUrl}/providers/)

## License

Data: ${DATA_LICENSE.name} (${DATA_LICENSE.url}), credit "${DATA_LICENSE.credit}".
Code: MIT, https://github.com/AndrewAvery7/promptspend
`;
}

/** `index.md`: the homepage, for agents. */
export function renderIndexMd(set: PageSet, input: LlmsTxtInput): string {
  const { siteUrl, apiUrl, generatedAt } = input;
  return `# PromptSpend: LLM API cost estimator

> Estimate what an LLM API workload will cost across ${set.models.length} models from ${set.providers.length} providers.
> Every price names its source and the date it was last confirmed. Free, open source, no accounts.

This is the markdown version of ${siteUrl}/, written for AI agents. Catalog behind this build: ${generatedAt}.

## What it does

The calculator at ${siteUrl}/ prices a real workload: conversation length, prompt
caching, batch discounts and reasoning overhead, on any model in the catalog, and
compares the monthly bill across models side by side.

${caveatBlock()}

## Where to look

- [Every model, by price](${siteUrl}/models/): the whole catalog, cheapest first
- [By provider](${siteUrl}/providers/): ${set.providers.length} providers
- [Head-to-head comparisons](${siteUrl}/compare/): ${set.comparisons.length} pairs costed on the same workloads
- [PromptSpend It](${siteUrl}/receipt/): a visible receipt request to paste into a conversation, answered once with what it cost
- [llms.txt](${siteUrl}/llms.txt): the short index for AI assistants
- [llms-full.txt](${siteUrl}/llms-full.txt): the full catalog as one markdown table

## For programs and coding tools

- [Pricing API](${apiUrl}): keyless, CORS-open, OpenAPI 3.1 described
- [Raw catalog](${siteUrl}/data/pricing.json)
- [MCP server](${MCP_PACKAGE_URL}): \`${MCP_INSTALL_COMMAND}\`; hosted at ${MCP_HOSTED_URL}
- [Agent Skill](${AGENT_SKILL_URL})

Prefer the API or the MCP server over scraping pages.
`;
}
