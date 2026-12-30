/**
 * `/subscription-or-api/`: at what monthly use does a coding plan cost less
 * than paying the API?
 *
 * Only the plan prices come from `data/plans.json`, each read on the vendor's
 * own page on the day given there. Everything else is the calculator's engine
 * and this morning's catalog. The page cannot say how much work a plan allows,
 * because the vendors do not publish it, and it says so instead of guessing.
 */
import { conversationCost, sessionTokens, SUGGESTED_CACHE_SHARE } from '../engine/cost';
import { formatCount, formatDay, formatMoney, formatPercent } from '../engine/format';
import type { Model, PricingCatalog } from '../pricing/types';
import { blendedPricing } from './pages';
import { BILL_CHECK_PATH } from './bill-check-page';
import { JOBS } from './cheapest-pages';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  href,
  layout,
  type RenderContext,
} from './render';

export const PLAN_PAGE_PATH = '/subscription-or-api/';
/** Working days in a month, for "sessions a day". */
export const WORK_DAYS = 22;
/** Reading the plan pages again is due after this many days. */
const STALE_DAYS = 45;
/** A round server rent for the self-hosting example. An assumption, and labeled as one. */
const EXAMPLE_RENT = 2_000;
const EXAMPLE_MODEL = 'deepseek-deepseek-v4-flash';
const SELF_HOST_CALCULATOR = 'https://www.aipricing.guru/self-hosted-ai-model-costs/';

export interface PlanVendor {
  name: string;
  covers: string;
  url: string;
  readOn: string;
  limits: string;
  /** True where the vendor states exactly how much use a plan includes. */
  exact: boolean;
  everyday: string;
  top: string | null;
  plans: { name: string; usd: number; includedUsd?: number }[];
}

export function assertPlans(value: unknown): asserts value is { vendors: PlanVendor[] } {
  const vendors = (value as { vendors?: unknown } | null)?.vendors;
  if (!Array.isArray(vendors) || vendors.length === 0) throw new Error('plans.json: no vendors');
  for (const vendor of vendors as Partial<PlanVendor>[]) {
    const label = `plans.json: ${vendor.name ?? 'a vendor'}`;
    if (!vendor.name || !vendor.covers || !vendor.limits || !vendor.everyday)
      throw new Error(`${label} is missing a field`);
    if (!vendor.url?.startsWith('https://')) throw new Error(`${label} needs an https address`);
    if (!/^20\d\d-\d\d-\d\d$/.test(vendor.readOn ?? '')) throw new Error(`${label} needs a readOn date`);
    if (!vendor.plans?.length || vendor.plans.some((plan) => !plan.name || !(plan.usd > 0)))
      throw new Error(`${label} needs plans with a price`);
    if (vendor.exact !== vendor.plans.every((plan) => (plan.includedUsd ?? 0) > 0))
      throw new Error(`${label}: "exact" and includedUsd disagree`);
  }
}

/** What a person should look at: old readings, and models that have left the catalog. */
export function planWarnings(
  vendors: readonly PlanVendor[],
  catalog: PricingCatalog,
  today: string,
): string[] {
  const live = new Set(catalog.models.filter((m) => m.status === 'current').map((m) => m.id));
  return vendors.flatMap((vendor) => {
    const age = (Date.parse(today) - Date.parse(vendor.readOn)) / 86_400_000;
    return [
      ...(age > STALE_DAYS ? [`${vendor.name}: plan prices were last read ${Math.floor(age)} days ago`] : []),
      ...[vendor.everyday, vendor.top].flatMap((id) =>
        id !== null && !live.has(id) ? [`${vendor.name}: ${id} is no longer a current model`] : [],
      ),
    ];
  });
}

const CODING = JOBS.find((job) => job.slug === 'coding-agent')!;

export interface SessionPrice {
  model: Model;
  path: string | undefined;
  /** One coding session with the usual share of input read from cache. */
  cached: number;
  full: number;
}

function priceSession(
  id: string | null,
  catalog: PricingCatalog,
  paths: Readonly<Record<string, string>>,
  asOf: Date,
): SessionPrice | null {
  const model = catalog.models.find((m) => m.id === id && m.status === 'current');
  if (!model) return null;
  const cost = (cachedInputShare: number): number =>
    conversationCost(model, CODING.workload, { asOf, cachedInputShare }).total;
  return { model, path: paths[model.id], cached: cost(SUGGESTED_CACHE_SHARE), full: cost(0) };
}

/** Whole sessions a month at which the API bill reaches the plan's price. */
export const breakEven = (planUsd: number, session: number): number => Math.ceil(planUsd / session);

export function renderPlanPage(
  vendors: readonly PlanVendor[],
  catalog: PricingCatalog,
  paths: Readonly<Record<string, string>>,
  asOf: Date,
  lastmod: string,
  ctx: RenderContext,
): string {
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Subscription or API', path: null },
  ];
  const heading = 'Coding plan or API: which costs less?';
  const today = formatDay(asOf.toISOString().slice(0, 10));
  const link = (row: SessionPrice): string =>
    row.path
      ? `<a href="${escapeHtml(href(ctx, row.path))}">${escapeHtml(row.model.displayName)}</a>`
      : escapeHtml(row.model.displayName);
  const priced = vendors.map((vendor) => ({
    vendor,
    everyday: priceSession(vendor.everyday, catalog, paths, asOf),
    top: priceSession(vendor.top, catalog, paths, asOf),
  }));
  const reads = vendors.map((vendor) => vendor.readOn).sort();
  const readSpan =
    reads[0] === reads.at(-1)
      ? `on ${formatDay(reads[0]!)}`
      : `between ${formatDay(reads[0]!)} and ${formatDay(reads.at(-1)!)}`;

  // The two $20 plans, which is where most people start.
  const starters = priced.flatMap(({ vendor, everyday }) => {
    const plan = vendor.plans.find((entry) => entry.usd === 20);
    return plan && everyday
      ? [{ name: `${vendor.name} ${plan.name}`, row: everyday, at: breakEven(plan.usd, everyday.cached) }]
      : [];
  });
  const same = starters.every((s) => s.at === starters[0]!.at);
  const startWords = same
    ? `about ${formatCount(starters[0]?.at ?? 0)} coding sessions a month on ${starters.map((s) => `${s.row.model.displayName} (${s.name})`).join(' or ')}`
    : starters
        .map(
          (s) =>
            `about ${formatCount(s.at)} coding sessions a month on ${s.row.model.displayName} (${s.name})`,
        )
        .join(', and ');
  const answer = `${starters.length > 0 ? `On ${today}, a $20 plan costs the same as ${startWords}.` : `As of ${today}, it depends on how many sessions you run.`} Do less than the break-even and the API is cheaper. Do more and the plan is cheaper, as long as you stay inside its limits, which most vendors do not publish.`;

  const tokens = sessionTokens(CODING.workload);
  const cell = (plan: { usd: number }, row: SessionPrice | null): string => {
    if (!row) return '<td class="num">none listed</td>';
    const at = breakEven(plan.usd, row.cached);
    return `<td class="num">${formatCount(at)}<br /><span class="small muted">${(at / WORK_DAYS).toFixed(1)} a workday</span></td>`;
  };
  const tables = priced
    .map(
      ({ vendor, everyday, top }) => `
        <h3>${escapeHtml(vendor.name)}</h3>
        <p>Covers ${escapeHtml(vendor.covers)}. ${escapeHtml(vendor.limits)} <a href="${escapeHtml(vendor.url)}" rel="nofollow noopener">Source</a>, read ${formatDay(vendor.readOn)}.</p>
        <div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">${escapeHtml(vendor.name)}: break-even sessions a month, by model</caption>
            <thead><tr><th scope="col">Plan</th><th scope="col" class="num">Price a month</th>${vendor.exact ? '<th scope="col" class="num">API use included</th>' : ''}<th scope="col" class="num">${everyday ? escapeHtml(everyday.model.displayName) : 'Everyday model'}</th>${vendor.top ? `<th scope="col" class="num">${top ? escapeHtml(top.model.displayName) : 'Top model'}</th>` : ''}</tr></thead>
            <tbody>
${vendor.plans
  .map(
    (plan) =>
      `              <tr><td>${escapeHtml(plan.name)}</td><td class="num">${formatMoney(plan.usd)}</td>${vendor.exact ? `<td class="num">${formatMoney(plan.includedUsd!)}</td>` : ''}${cell(plan, everyday)}${vendor.top ? cell(plan, top) : ''}</tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>`,
    )
    .join('\n');

  const sessions = [
    ...new Map(
      priced
        .flatMap((p) => [p.everyday, p.top])
        .flatMap((row) => (row ? [[row.model.id, row] as const] : [])),
    ).values(),
  ].sort((a, b) => a.cached - b.cached);
  const example = catalog.models.find((m) => m.id === EXAMPLE_MODEL && m.status === 'current');
  const exampleWords = example
    ? ` For example, ${escapeHtml(example.displayName)} costs $${blendedPricing(example.pricing).toFixed(2)} per million tokens through the API, counting three tokens read for each one written. If a server for it cost you ${formatMoney(EXAMPLE_RENT)} a month (our assumption, not a quote), you would need about ${(EXAMPLE_RENT / blendedPricing(example.pricing) / 1_000).toFixed(1)} billion tokens a month to break even, before any of the work of running it.`
    : '';

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${heading}</h1>
        <p class="lede">API prices as of ${today}. Plan prices read on each vendor’s own page ${readSpan}.</p>
        <section class="card answer" aria-label="Short answer">
          <p class="answer-text">${escapeHtml(answer)}</p>
          <p class="answer-next"><a href="#plans">Break-even by plan</a><a href="#check">Check your own use</a></p>
        </section>

        <h2 id="session">What we count as a session</h2>
        <p>
          ${escapeHtml(CODING.shape)} That adds up to ${formatCount(tokens.inputTokens)} tokens read and
          ${formatCount(tokens.outputTokens)} written, because each step sends the earlier ones again. We assume
          ${formatPercent(SUGGESTED_CACHE_SHARE)} of the reading comes from the vendor’s cache at its lower price.
        </p>
        <p>
          Real sessions vary a lot. One that works through a large codebase can use many times more, and then a plan
          pays off after far fewer sessions.
        </p>
        <div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">One coding session, paid through the API</caption>
            <thead><tr><th scope="col">Model</th><th scope="col" class="num">With caching</th><th scope="col" class="num">Without</th></tr></thead>
            <tbody>
${sessions.map((row) => `              <tr><td>${link(row)}</td><td class="num">${formatMoney(row.cached)}</td><td class="num">${formatMoney(row.full)}</td></tr>`).join('\n')}
            </tbody>
          </table>
        </div>
        <p class="actions"><a class="cta" href="${escapeHtml(href(ctx, '/cheapest/coding-agent/'))}">Compare every model for coding</a></p>

        <h2 id="plans">Break-even by plan</h2>
        <p>
          Each number is how many sessions a month would cost as much through the API as the plan costs. It is not how
          many sessions the plan lets you run, which most vendors describe only in words or wide ranges. “A workday” divides by ${WORK_DAYS} days.
        </p>
${tables}

        <h2 id="check">Check your own use</h2>
        <ol>
          <li>Work for a week the way you normally do, on an API key with a spending limit.</li>
          <li>Look up what the week cost in the vendor’s usage page, and multiply by four. If you only have token counts, <a href="${escapeHtml(href(ctx, BILL_CHECK_PATH))}">the bill checker</a> prices them.</li>
          <li>If that is well above the plan’s price, try the plan for a month and note how often you hit a limit.</li>
        </ol>
        <p>
          A plan also caps what you can lose: when you reach a limit you wait or choose to pay more. An API key with
          no spending limit keeps charging.
        </p>

        <h2 id="self-hosting">What about running a model yourself?</h2>
        <p>
          A rented server costs the same whether it is busy or idle, so it only pays when you keep it busy.${exampleWords}
        </p>
        <p>
          For most people the API is cheaper until they have steady, heavy use. There are good reasons to host a model
          that are not about price, such as keeping data on your own machines. To compare graphics cards and rents, use
          a specialist tool such as <a href="${SELF_HOST_CALCULATOR}" rel="nofollow noopener">AI Pricing Guru’s self-hosting calculator</a>. That site says it earns commission on some of its links.
        </p>
      </main>`;

  const description = `How many coding sessions a month before a Claude, ChatGPT, Copilot, Google or Grok plan costs less than the API. Prices checked ${formatDay(reads[0]!)}.`;
  return layout(ctx, {
    pageType: 'feature',
    path: PLAN_PAGE_PATH,
    title: 'Coding plan or API: which costs less? Break-even by plan',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, PLAN_PAGE_PATH),
      {
        '@type': 'WebPage',
        name: heading,
        url: absolute(ctx, PLAN_PAGE_PATH),
        description,
        dateModified: lastmod,
      },
    ],
    body,
  });
}
