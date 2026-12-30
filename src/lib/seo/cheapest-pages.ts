/**
 * "What is the cheapest model for my job?": one page per job, and a list of them.
 *
 * Every figure is worked out by the calculator's own engine from this morning's
 * catalog. Each page gives two answers, the cheapest model of all and the
 * cheapest with a capability score of 90 or more, because the first is rarely
 * what somebody ends up using and the second alone would hide it.
 *
 * Models are ranked at their regular price. An introductory price ends on a set
 * day, so a model that wins only because of one is named beside the answer, with
 * that day, and the answer stays true the morning after.
 *
 * What a page must never say is that a cheap model finishes the job. It prices
 * one attempt; a model that needs three attempts costs three times as much.
 */
import { conversationCost, costAtScale, SUGGESTED_CACHE_SHARE, type Workload } from '../engine/cost';
import { formatCount, formatDay, formatMoney } from '../engine/format';
import { DEFAULT_SCENARIO, encodeScenario } from '../url/scenario';
import type { Model, PricingCatalog } from '../pricing/types';
import { offPeak } from './figures';
import { WORKLOAD_PROFILES } from './workloads';
import type { PageSet } from './pages';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  faqLd,
  faqSection,
  href,
  layout,
  type RenderContext,
} from './render';
import type { Faq } from './faq';
import { embeddingsHtml } from './other-prices';

export const CHEAPEST_PATH = '/cheapest/';
/** The score a model needs for the second answer. */
export const HIGH_SCORE = 90;
/** Rows in the table of every model. The rest are one link away, on /models/. */
const ROWS_SHOWN = 20;

type Saving = 'cache' | 'batch' | null;

export interface Job {
  slug: string;
  /** After "Cheapest LLM for ": "a coding agent". */
  name: string;
  /** In a list: "Coding agent". */
  label: string;
  workload: Workload;
  perDay: number;
  /** One run of the job, and many. */
  unit: string;
  units: string;
  /** Costs are shown for this many runs: tiny ones are unreadable singly. */
  per: number;
  /** The discount this job can normally use. */
  saving: Saving;
  /** The job in one sentence. */
  shape: string;
  /** What moves this job's bill, true whatever the prices are. */
  advice: readonly { heading: string; text: string }[];
  savingNote: string;
}

function profile(id: string): { workload: Workload; perDay: number } {
  const found = WORKLOAD_PROFILES.find((entry) => entry.id === id);
  if (!found) throw new Error(`no workload profile "${id}"`);
  return { workload: found.workload, perDay: found.scale.conversationsPerDay };
}

export const JOBS: readonly Job[] = [
  {
    slug: 'coding-agent',
    name: 'a coding agent',
    label: 'Coding agent',
    ...profile('coding-agent'),
    unit: 'session',
    units: 'sessions',
    per: 1,
    saving: 'cache',
    shape:
      'One session is 12 steps. The agent carries 3,000 tokens of instructions, reads about 1,500 new tokens at each step and writes about 2,500.',
    advice: [
      {
        heading: 'Every step sends the whole session again',
        text: 'The model keeps no memory between steps, so step 12 pays again for everything in steps 1 to 11. Two short sessions cost less than one long one.',
      },
      {
        heading: 'Failed attempts are not in these figures',
        text: 'The table prices one pass. If a cheaper model needs three tries where another needs one, multiply its row by three before you compare.',
      },
      {
        heading: 'Hidden thinking is billed as output',
        text: 'Many models write reasoning you never see and charge for it at the output rate. The calculator has a setting for it; this table leaves it out.',
      },
    ],
    savingNote: 'Caching fits this job well: most of each step repeats the step before it.',
  },
  {
    slug: 'support-chatbot',
    name: 'a support chatbot',
    label: 'Support chatbot',
    ...profile('chatbot'),
    unit: 'conversation',
    units: 'conversations',
    per: 1_000,
    saving: 'cache',
    shape:
      'One conversation is six questions and six answers. The bot carries 800 tokens of instructions, each question is about 400 tokens and each answer about 900.',
    advice: [
      {
        heading: 'Answer length counts twice',
        text: 'Output tokens cost several times as much as input tokens on most models, and each answer is then sent back as input on every later turn. A shorter answer saves both times.',
      },
      {
        heading: 'Long chats cost more than their share',
        text: 'Each turn re-sends the chat so far. Handing over to a person after a set number of turns keeps the longest chats from running up the bill.',
      },
      {
        heading: 'The model fee is only part of the cost',
        text: 'Help-desk software, search over your help pages and a person to check answers are separate. None of them is in this table.',
      },
    ],
    savingNote:
      'Caching covers the fixed instructions and the earlier turns, which are the same on every call. Some vendors only cache prompts above a minimum size, so check that yours is long enough.',
  },
  {
    slug: 'long-document-summarizing',
    name: 'summarizing long documents',
    label: 'Long-document summarizing',
    ...profile('summarizer'),
    unit: 'document',
    units: 'documents',
    per: 1_000,
    saving: 'batch',
    shape:
      'One document is about 12,000 tokens (roughly 9,000 words), sent with 200 tokens of instructions. Its summary is about 800 tokens. There is no back-and-forth.',
    advice: [
      {
        heading: 'The input price decides this one',
        text: 'The model reads about 15 tokens for every one it writes. Compare input prices first.',
      },
      {
        heading: 'Watch the long-context price',
        text: 'Some vendors charge a higher rate once a single request passes a size limit. This document is under those limits; a whole book may not be. The calculator applies the higher rate where a vendor publishes one.',
      },
      {
        heading: 'Splitting a document is not free',
        text: 'Cutting a document into parts and then summarizing the summaries adds a second pass. Price both passes.',
      },
    ],
    savingNote:
      'Summaries can usually wait, so the batch price applies: the vendor returns the work later, often within a day, for a lower rate.',
  },
  {
    slug: 'document-search',
    name: 'document search (RAG)',
    label: 'Document search (RAG)',
    workload: { systemTokens: 500, userTokens: 6_000, outputTokens: 500, turns: 1 },
    perDay: 5_000,
    unit: 'question',
    units: 'questions',
    per: 1_000,
    saving: null,
    shape:
      'One question comes with about 6,000 tokens of passages found in your documents, plus 500 tokens of instructions. The answer is about 500 tokens.',
    advice: [
      {
        heading: 'Fewer passages, smaller bill',
        text: 'The passages are most of what the model reads. Sending the best five instead of the best ten cuts the input almost in half. Check that the answers stay as good.',
      },
      {
        heading: 'Search has its own costs',
        text: 'Turning your documents into a searchable index, storing it and ranking the results are charged separately. The tables above cover only the model that writes the answer. Indexing prices are below.',
      },
      {
        heading: 'Caching helps less here',
        text: 'The passages change with every question, so little of the prompt repeats. That is why this page has no caching column.',
      },
    ],
    savingNote: '',
  },
  {
    slug: 'high-volume-classification',
    name: 'high-volume classification',
    label: 'High-volume classification',
    workload: { systemTokens: 400, userTokens: 300, outputTokens: 20, turns: 1 },
    perDay: 100_000,
    unit: 'item',
    units: 'items',
    per: 1_000,
    saving: 'batch',
    shape:
      'One item is a short text of about 300 tokens, sent with 400 tokens of instructions. The model answers with a label of about 20 tokens.',
    advice: [
      {
        heading: 'Your instructions are more than half the input',
        text: 'They are sent again with every item. Shortening them, or putting several items in one request, lowers the bill directly.',
      },
      {
        heading: 'Turn hidden thinking off if you can',
        text: 'A model that thinks for 500 tokens before writing a 20-token label costs far more than this table shows. Check the setting on your model.',
      },
      {
        heading: 'Test on your own labels first',
        text: 'Small models are often good enough for sorting, and sometimes they are not. A few hundred items you have already labeled will tell you, and cost very little to run.',
      },
    ],
    savingNote:
      'Sorting work can usually wait, so the batch price applies: the vendor returns the work later, often within a day, for a lower rate.',
  },
];

export interface JobRow {
  model: Model;
  provider: string;
  path: string | undefined;
  score: number | null;
  /** One run of the job, at the regular price. */
  each: number;
  perMonth: number;
  /** With this job's usual discount; null when no rate for it is on file. */
  perMonthSaved: number | null;
  /** What one run costs on an introductory price still in force, and its last day. */
  intro: { each: number; until: string } | null;
}

export interface JobPage {
  job: Job;
  path: string;
  /** Cheapest first. */
  rows: readonly JobRow[];
  /** Models that could not take the job: a request too large, an answer too long. */
  unable: number;
  /** Current models no job page ranks: made for one field, or a second name for another. */
  leftOut: { specialized: number; duplicates: number };
  asOf: string;
  lastmod: string;
}

/** The model as it is priced once any introductory price has ended. */
function atRegularPrice(model: Model): Model {
  const pricing = { ...model.pricing };
  delete pricing.intro;
  return { ...model, pricing };
}

export const jobPath = (job: Pick<Job, 'slug'>): string => `${CHEAPEST_PATH}${job.slug}/`;

function savedPerMonth(model: Model, job: Job, asOf: Date): number | null {
  if (job.saving === null) return null;
  const { pricing } = model;
  const offered =
    job.saving === 'cache' ? pricing.cachedInput !== undefined : pricing.batchDiscount !== undefined;
  if (!offered) return null;
  const cost = conversationCost(model, job.workload, {
    asOf,
    ...(job.saving === 'cache' ? { cachedInputShare: SUGGESTED_CACHE_SHARE } : { useBatchApi: true }),
  });
  return monthly(cost.total, job);
}

function monthly(each: number, job: Job): number {
  return costAtScale(each, {
    conversationsPerDay: job.perDay,
    monthlyActiveUsers: 0,
    revenuePerUserPerMonth: 0,
  }).perMonth;
}

export function buildJobPages(catalog: PricingCatalog, set: PageSet, asOf: Date): JobPage[] {
  const providers = new Map(catalog.providers.map((provider) => [provider.id, provider.name]));
  const paths = new Map(set.models.map((page) => [page.id, page.path]));
  const today = asOf.toISOString().slice(0, 10);
  const current = catalog.models.filter((model) => model.status === 'current');
  const specialized = current.filter((model) => model.specialty !== undefined).length;
  const models = current.filter((model) => model.specialty === undefined && model.aliasOf === undefined);
  const leftOut = { specialized, duplicates: current.length - specialized - models.length };
  return JOBS.map((job) => {
    let unable = 0;
    const rows = models.flatMap((model): JobRow[] => {
      const regular = atRegularPrice(model);
      const cost = conversationCost(regular, job.workload, { asOf });
      if (cost.warnings.length > 0) {
        unable += 1;
        return [];
      }
      const { intro } = model.pricing;
      return [
        {
          model,
          provider: providers.get(model.providerId) ?? model.providerId,
          path: paths.get(model.id),
          score: model.capabilityIndex ?? null,
          each: cost.total,
          perMonth: monthly(cost.total, job),
          perMonthSaved: savedPerMonth(regular, job, asOf),
          intro:
            intro && intro.until >= today
              ? { each: conversationCost(model, job.workload, { asOf }).total, until: intro.until }
              : null,
        },
      ];
    });
    rows.sort(
      (a, b) => a.each - b.each || (b.score ?? 0) - (a.score ?? 0) || a.model.id.localeCompare(b.model.id),
    );
    return { job, path: jobPath(job), rows, unable, leftOut, asOf: today, lastmod: set.modelsIndex.lastmod };
  });
}

/** The two answers, as rows, at regular prices. Either can be missing on a very thin catalog. */
export function answers(page: JobPage): { overall: JobRow | undefined; scored: JobRow | undefined } {
  return {
    overall: page.rows[0],
    scored: page.rows.find((row) => row.score !== null && row.score >= HIGH_SCORE),
  };
}

/** The model an introductory price puts below the regular-price answer for now, if one does. */
export function introWinner(
  page: JobPage,
): (JobRow & { intro: { each: number; until: string } }) | undefined {
  const { overall } = answers(page);
  return page.rows
    .flatMap((row) => (row.intro ? [{ ...row, intro: row.intro }] : []))
    .filter((row) => overall !== undefined && row.intro.each < overall.each)
    .sort((a, b) => a.intro.each - b.intro.each || a.model.id.localeCompare(b.model.id))[0];
}

/** "$0.35 a session", "$1.20 per 1,000 questions". */
function unitPrice(each: number, job: Job): string {
  return job.per === 1
    ? `${formatMoney(each)} a ${job.unit}`
    : `${formatMoney(each * job.per)} per ${formatCount(job.per)} ${job.units}`;
}

function scoreWords(row: JobRow): string {
  return row.score === null ? 'not scored' : `score ${row.score}`;
}

/** The dated answer, in plain text: the page, its markup and llms.txt all print this. */
export function answerText(page: JobPage): string {
  const { overall, scored } = answers(page);
  const { job } = page;
  if (!overall) return '';
  const when = formatDay(page.asOf);
  const volume = `${formatCount(job.perDay)} ${job.units} a day`;
  const describe = (row: JobRow): string =>
    `${row.model.displayName} from ${row.provider}, at ${unitPrice(row.each, job)}, or ${formatMoney(row.perMonth)} a month for ${volume}`;
  const promo = introWinner(page);
  const forNow = promo
    ? ` Until ${formatDay(promo.intro.until)}, ${promo.model.displayName} from ${promo.provider} costs less on an introductory price: ${unitPrice(promo.intro.each, job)}.`
    : '';
  if (scored && scored.model.id === overall.model.id) {
    return `On ${when}, the cheapest model for ${job.name} at its regular price is ${describe(overall)}. It is also the cheapest with a capability score of ${HIGH_SCORE} or more.${forNow}`;
  }
  const first = `On ${when}, the cheapest model for ${job.name} at its regular price is ${describe(overall)} (${scoreWords(overall)}).${forNow}`;
  return scored
    ? `${first} The cheapest with a capability score of ${HIGH_SCORE} or more is ${describe(scored)} (${scoreWords(scored)}).`
    : first;
}

/** When the prices in a table were last looked at, which is not the same day for every model. */
export function checkedSpan(rows: readonly Pick<JobRow, 'model'>[]): string {
  const days = rows.map((row) => row.model.provenance.lastVerified).sort();
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return '';
  return first === last
    ? `Prices checked ${formatDay(first)}`
    : `Prices checked between ${formatDay(first)} and ${formatDay(last)}`;
}

function calculator(ctx: RenderContext, page: JobPage): string {
  const { overall, scored } = answers(page);
  const { job } = page;
  const ids = [overall, scored].flatMap((row) => (row ? [row.model.id] : []));
  const query = encodeScenario({
    ...DEFAULT_SCENARIO,
    modelIds: [...new Set(ids)],
    systemTokens: job.workload.systemTokens,
    userTokens: job.workload.userTokens,
    outputTokens: job.workload.outputTokens,
    turns: job.workload.turns,
    conversationsPerDay: job.perDay,
  });
  return `${href(ctx, '/')}?${query}`;
}

/** "We leave out 16 models made for one field, ...", or nothing when none are. */
function leftOutWords({ specialized, duplicates }: JobPage['leftOut']): string {
  const parts = [
    ...(specialized > 0
      ? [
          `${specialized} ${specialized === 1 ? 'model' : 'models'} made for one field (such as health care or security)`,
        ]
      : []),
    ...(duplicates > 0
      ? [
          duplicates === 1
            ? '1 name that points to a model already listed'
            : `${duplicates} names that point to models already listed`,
        ]
      : []),
  ];
  return parts.length > 0 ? `We leave out ${parts.join(' and ')}.` : '';
}

function modelLink(ctx: RenderContext, row: JobRow): string {
  const name = escapeHtml(row.model.displayName);
  return row.path ? `<a href="${escapeHtml(href(ctx, row.path))}">${name}</a>` : name;
}

function table(ctx: RenderContext, page: JobPage, rows: readonly JobRow[], caption: string): string {
  const { job } = page;
  const each = job.per === 1 ? `Per ${job.unit}` : `Per ${formatCount(job.per)} ${job.units}`;
  const saving = job.saving === 'cache' ? 'Per month with caching' : 'Per month in batches';
  return `<div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">${escapeHtml(caption)}</caption>
            <thead><tr><th scope="col">Model</th><th scope="col" class="num">Capability score</th><th scope="col" class="num">${each}</th><th scope="col" class="num">Per month</th>${job.saving ? `<th scope="col" class="num">${saving}</th>` : ''}</tr></thead>
            <tbody>
${rows
  .map((row) => {
    const cheaperHours = offPeak(row.model.pricing);
    const intro = `${
      row.intro
        ? `<br /><span class="small muted">${escapeHtml(unitPrice(row.intro.each, job))} on an intro price until ${formatDay(row.intro.until)}</span>`
        : ''
    }${cheaperHours ? `<br /><span class="small muted">peak-hour price; ${cheaperHours.percentOff}% less at other times</span>` : ''}`;
    const saved =
      job.saving === null
        ? ''
        : `<td class="num">${row.perMonthSaved !== null ? formatMoney(row.perMonthSaved) : job.saving === 'batch' && row.model.pricing.noBatchDiscount ? 'no batch price' : 'not on file'}</td>`;
    return `              <tr><td>${modelLink(ctx, row)}<br /><span class="small muted">${escapeHtml(row.provider)}</span>${intro}</td><td class="num">${row.score ?? 'not scored'}</td><td class="num">${formatMoney(row.each * job.per)}</td><td class="num">${formatMoney(row.perMonth)}</td>${saved}</tr>`;
  })
  .join('\n')}
            </tbody>
          </table>
        </div>`;
}

function jobFaq(page: JobPage): Faq[] {
  const { job } = page;
  const scored = answers(page).scored;
  return [
    { question: `What is the cheapest LLM for ${job.name}?`, answer: answerText(page) },
    {
      question: 'Does the cheapest model do the job well?',
      answer: `This page cannot tell you. It compares prices for one attempt. Retries, checking and mistakes are not included, so try two or three models on your own work before you choose.${scored ? ` ${scored.model.displayName} is the cheapest one here with a score of ${HIGH_SCORE} or more, which makes it a fair place to start.` : ''}`,
    },
    {
      question: 'What is the capability score?',
      answer:
        'A rough estimate from 0 to 100 of how capable a model is, set by PromptSpend. It is not a benchmark result. A model marked "not scored" has not been rated yet, which says nothing about its quality.',
    },
  ];
}

export function renderJobPage(page: JobPage, pages: readonly JobPage[], ctx: RenderContext): string {
  const { job, rows } = page;
  const heading = `Cheapest LLM for ${job.name}`;
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Cheapest by job', path: CHEAPEST_PATH },
    { label: job.label, path: null },
  ];
  const scored = rows.filter((row) => row.score !== null && row.score >= HIGH_SCORE);
  const shown = rows.slice(0, ROWS_SHOWN);
  const faqs = jobFaq(page);
  const volume = `${formatCount(job.perDay)} ${job.units} a day, 30 days a month`;
  const savingLine =
    job.saving === 'cache'
      ? `The last column assumes ${Math.round(SUGGESTED_CACHE_SHARE * 100)}% of the input is read from the vendor’s cache, and adds one charge for writing the cache where the vendor publishes one. ${job.savingNote}`
      : job.savingNote;
  const others = pages.filter((other) => other.job.slug !== job.slug);

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(heading)}</h1>
        <p class="lede">${checkedSpan(rows)}. Every model page names the source and its date.</p>
        <section class="card answer" aria-label="Short answer">
          <p class="answer-text">${escapeHtml(answerText(page))}</p>
          <p class="answer-next"><a href="#all">All models</a><a href="#scored-90">Scored ${HIGH_SCORE} or more</a></p>
        </section>

        <h2 id="job">The job we priced</h2>
        <p>${escapeHtml(job.shape)} The monthly figures are for ${volume}. Retries are not included.</p>
        <p class="actions"><a class="cta" href="${escapeHtml(calculator(ctx, page))}">Use my own numbers</a></p>

        <h2 id="all">All models, cheapest first</h2>
        ${table(ctx, page, shown, `The ${shown.length} cheapest of ${rows.length} current models for ${job.name}`)}
        <p class="note">${savingLine ? `${escapeHtml(savingLine)} ` : ''}Prices are the regular ones; an introductory price is shown under the model’s name. ${leftOutWords(page.leftOut)} ${page.unable > 0 ? `${page.unable} more ${page.unable === 1 ? 'model is' : 'models are'} left out because one request would not fit. ` : ''}Every price is on <a href="${escapeHtml(href(ctx, '/models/'))}">the full model list</a>.</p>

        <h2 id="scored-90">Models scored ${HIGH_SCORE} or more</h2>
        ${scored.length > 0 ? table(ctx, page, scored, `Current models with a capability score of ${HIGH_SCORE} or more, cheapest first`) : `<p>No current model has a score of ${HIGH_SCORE} or more.</p>`}
        <p class="note">The score is our rough estimate of how capable a model is, from 0 to 100. It is not a benchmark, and it does not promise that a model can finish your work.</p>

        <h2 id="advice">What moves this bill</h2>
${job.advice
  .map((item) => `        <h3>${escapeHtml(item.heading)}</h3>\n        <p>${escapeHtml(item.text)}</p>`)
  .join('\n')}
${job.slug === 'document-search' ? embeddingsHtml(ctx.embeddings, new Date(ctx.generatedAt)) : ''}${faqSection(faqs)}
        <h2 id="other-jobs">Other jobs</h2>
        <ul>
${others.map((other) => `          <li><a href="${escapeHtml(href(ctx, other.path))}">Cheapest LLM for ${escapeHtml(other.job.name)}</a></li>`).join('\n')}
        </ul>
      </main>`;

  const { overall } = answers(page);
  const description = `The cheapest LLM for ${job.name} on ${formatDay(page.asOf)}${overall ? `: ${overall.model.displayName}` : ''}. ${rows.length} models ranked by cost per ${job.unit} and per month.`;
  return layout(ctx, {
    pageType: 'hub',
    path: page.path,
    title: `${heading}: ${rows.length} models by cost`,
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      {
        '@type': 'WebPage',
        name: heading,
        url: absolute(ctx, page.path),
        description,
        dateModified: page.lastmod,
      },
      {
        '@type': 'ItemList',
        name: `${heading}, cheapest first`,
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        numberOfItems: shown.length,
        itemListElement: shown.map((row, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: row.model.displayName,
          ...(row.path ? { url: absolute(ctx, row.path) } : {}),
        })),
      },
      ...faqLd(faqs),
    ],
    body,
  });
}

export function renderCheapestIndex(
  pages: readonly JobPage[],
  ctx: RenderContext,
  /** The page comparing price sites, once it is published. */
  priceSites: string | null = null,
  /** Quality and speed beside the price: empty until it may be published. */
  quality = '',
): string {
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Cheapest by job', path: null },
  ];
  const heading = 'The cheapest LLM for each job';
  const answer = (row: JobRow | undefined, job: Job): string =>
    row
      ? `${modelLink(ctx, row)}<br /><span class="small muted">${escapeHtml(unitPrice(row.each, job))}</span>`
      : 'none';
  const forNow = (page: JobPage): string => {
    const promo = introWinner(page);
    return promo
      ? `<br /><span class="small muted">Until ${formatDay(promo.intro.until)}, ${modelLink(ctx, promo)} is cheaper on an intro price: ${escapeHtml(unitPrice(promo.intro.each, page.job))}</span>`
      : '';
  };
  const all = pages.flatMap((page) => page.rows);
  const ranked = Math.max(0, ...pages.map((page) => page.rows.length));
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${heading}</h1>
        <p class="lede">
          Pick the job closest to yours. We rank up to ${ranked} current models by what the job costs at their
          regular prices, and you can swap in your own numbers. ${checkedSpan(all)}.
        </p>
        <div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">The cheapest model for each job at regular prices, and the cheapest scored ${HIGH_SCORE} or more</caption>
            <thead><tr><th scope="col">Job</th><th scope="col">Cheapest of all</th><th scope="col">Cheapest scored ${HIGH_SCORE} or more</th></tr></thead>
            <tbody>
${pages
  .map((page) => {
    const { overall, scored } = answers(page);
    return `              <tr><td><a href="${escapeHtml(href(ctx, page.path))}">${escapeHtml(page.job.label)}</a></td><td>${answer(overall, page.job)}${forNow(page)}</td><td>${answer(scored, page.job)}</td></tr>`;
  })
  .join('\n')}
            </tbody>
          </table>
        </div>
        <p class="note">
          These are regular list prices for one attempt. They do not say whether a model does the job well, and
          retries are not included. The score is our rough estimate of capability, not a benchmark. Each job page
          lists the ${ROWS_SHOWN} cheapest models and every one scored ${HIGH_SCORE} or more. ${pages[0] ? leftOutWords(pages[0].leftOut) : ''}
        </p>${quality}
        <h2>Is your job not here?</h2>
        <p>
          Put your own token counts in <a href="${escapeHtml(href(ctx, '/'))}">the calculator</a>, or see
          <a href="${escapeHtml(href(ctx, '/models/'))}">every model by price</a>.
        </p>${
          priceSites
            ? `
        <p>To check a price somewhere else, see <a href="${escapeHtml(href(ctx, priceSites))}">other LLM price sites, compared</a>.</p>`
            : ''
        }
      </main>`;
  const description =
    'The cheapest LLM API for a coding agent, a support chatbot, summarizing, document search and classification, ranked by regular list price.';
  return layout(ctx, {
    pageType: 'hub',
    path: CHEAPEST_PATH,
    title: 'Cheapest LLM by job: coding, chat, summaries, RAG and sorting',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, CHEAPEST_PATH),
      { '@type': 'CollectionPage', name: heading, url: absolute(ctx, CHEAPEST_PATH), description },
    ],
    body,
  });
}
