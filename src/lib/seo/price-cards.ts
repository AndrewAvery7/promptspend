/**
 * The parts of a generated page that answer the price question first: the price
 * card on a model page, the verdict and the two model cards on a comparison
 * page, and the pieces every long price table shares on a phone.
 *
 * Everything here is plain HTML and the stylesheet (`css.ts`). Nothing needs a
 * script: "Show all" and the caching switch are ordinary form controls read by
 * CSS, and a browser that cannot do that shows everything.
 */
import type { Model, Pricing } from '../pricing/types';
import { isVendorChecked } from '../pricing/provenance';
import { figureChecks, type PriceEvidence } from '../pricing/evidence';
import { formatDay, formatMoney } from '../engine/format';
import { rateFigure, ratePhrase } from './figures';
import {
  cachedShare,
  type ComparisonPage,
  type ModelPage,
  type PairLabel,
  type WorkedExample,
} from './pages';
import { escapeHtml } from './render';
import { WORKLOAD_PROFILES } from './workloads';

const TICK = '<span class="tick" aria-hidden="true">✓</span>';

/** Where and when the two headline prices were last seen, for a link or a cell. */
export interface PriceCheck {
  /** True only when the price was read on the vendor's own page. */
  onVendorPage: boolean;
  /** YYYY-MM-DD */
  on: string;
  url?: string;
}

/**
 * The check behind a model's input and output price. The daily check records
 * the day it last found each figure on the vendor's page; when it has found
 * both, that is the date and page to show, and the older of the two days is the
 * honest one. Otherwise the row's own date stands.
 */
export function priceCheck(
  model: Model,
  effective: Pricing,
  evidence: PriceEvidence | undefined,
): PriceCheck {
  const { provenance } = model;
  if (!isVendorChecked(provenance)) return { onVendorPage: false, on: provenance.lastVerified };
  const at = effective === model.pricing ? '' : 'intro.';
  const checks = figureChecks(model, evidence);
  const seen = ['input', 'output'].map((field) => checks.find((check) => check.field === `${at}${field}`));
  const [input, output] = seen;
  if (input?.verifiedOn && output?.verifiedOn) {
    const older = input.verifiedOn <= output.verifiedOn ? input : output;
    return { onVendorPage: true, on: older.verifiedOn!, url: older.url };
  }
  return { onVendorPage: true, on: provenance.lastVerified, url: provenance.verifiedUrl };
}

/** The first example the model can actually run: a bill for a job that does not
 *  fit its context window is not an answer. */
function headlineExample(examples: readonly WorkedExample[]): WorkedExample | undefined {
  return examples.find((example) => example.warnings.length === 0);
}

const JOB: Record<string, string> = {
  chatbot: 'A support chatbot',
  summarizer: 'A document summarizer',
  'coding-agent': 'A coding agent',
};

/** What every bill on these pages leaves out, in words that stay true whether
 *  the price is the regular one or a promotion. */
export const BEFORE_DISCOUNTS = 'before caching or batch discounts';

/** The price a bill is worked out at: the regular one, or a promotion with its
 *  last day and the bill that follows it. */
function billBasis(example: WorkedExample): string {
  return example.promo
    ? `at the intro price, until ${formatDay(example.promo.until)}; then ${formatMoney(example.promo.perMonthAfter)} a month`
    : BEFORE_DISCOUNTS;
}

/** What the "with caching" bills count, which is what `withCaching` in pages.ts sums. */
export function cachingBasis(pricings: readonly Pricing[]): string {
  const shares = WORKLOAD_PROFILES.map((profile) => ({ profile, share: cachedShare(profile) }))
    .filter(({ share }) => share > 0)
    .map(
      ({ profile, share }) =>
        `${Math.round(share * 100)}% of the ${profile.label.toLowerCase()}’s input tokens`,
    );
  const cached = pricings.filter((pricing) => pricing.cachedInput !== undefined);
  const written = cached.filter((pricing) => pricing.cacheWrite !== undefined);
  const dearWrites = written.some((pricing) => pricing.cacheWrite! > pricing.input);
  return [
    `With caching, ${shares.join(' and ')} are read from the vendor’s cache, the most each can reuse of its own conversation.`,
    written.length === 0
      ? 'No cache-write price is on file, so none is counted.'
      : `One cache write per conversation is counted, for the same share of the first request${written.length < cached.length ? ', where the vendor publishes a write price' : ''}.${dearWrites ? ' Writing every later turn to the cache too would cost a little more.' : ''}`,
    ...(cached.some((pricing) => pricing.cacheStoragePerMillionTokenHour !== undefined)
      ? ['Cache storage is billed by the hour and is not counted.']
      : []),
    'The calculator gives the same bill at the same cache-hit share.',
  ].join(' ');
}

/** The card under a model page's title: price, one real bill, the way in, the proof. */
export function priceCard(page: ModelPage, check: PriceCheck, calculatorUrl: string): string {
  const { model, effective } = page;
  const figure = (value: number, caption: string) =>
    `            <div><span class="price-card__figure">${escapeHtml(rateFigure(value))}</span><span class="price-card__caption">${caption}</span></div>`;
  const example = headlineExample(page.examples);
  const notes: string[] = [];
  if (model.status === 'deprecated') {
    notes.push('Retired by its vendor. These are the last prices it was sold at.');
  }
  if (page.promotional) {
    notes.push(
      `These are promotional rates, in force until ${formatDay(model.pricing.intro?.until ?? '')}. From the next day the standard rates apply: ${ratePhrase(model.pricing.input)} in / ${ratePhrase(model.pricing.output)} out per 1M tokens.`,
    );
  }
  const words = check.onVendorPage
    ? `Checked on ${page.providerName}’s own page ${formatDay(check.on)}`
    : `Seen in a public price feed ${formatDay(check.on)}, not checked on ${page.providerName}’s own page`;
  const source = check.url
    ? `<a href="${escapeHtml(check.url)}" rel="nofollow noopener">${escapeHtml(words)}</a>`
    : `<a href="#source">${escapeHtml(words)}</a>`;

  return `<div class="card price-card">
          <div class="price-card__figures">
${figure(effective.input, 'per 1M input tokens')}
${figure(effective.output, 'per 1M output tokens')}
          </div>
${notes.map((note) => `          <p class="price-card__note">${escapeHtml(note)}</p>\n`).join('')}          <div class="price-card__bill">
${
  example
    ? `            <p>${escapeHtml(JOB[example.profile.id] ?? example.profile.label)} costs about <strong>${escapeHtml(formatMoney(example.perMonth))} a month</strong></p>
            <p class="price-card__basis">${escapeHtml(example.profile.summary)}, ${escapeHtml(billBasis(example))}</p>
`
    : ''
}            <a class="cta" href="${escapeHtml(calculatorUrl)}">Price your own workload</a>
          </div>
          <p class="price-card__source">${check.onVendorPage ? `${TICK} ` : ''}${source}</p>
        </div>`;
}

/** The two lines under a worked bill: with caching, and through the batch queue. */
export function cheaperWays(example: WorkedExample, model: Model, batchState: string): string {
  const percent = (saving: number) => `${Math.round(saving * 100)}% less`;
  const caching =
    example.cached === 'one-shot'
      ? 'Caching does not help one-shot jobs'
      : example.cached === 'no-rate'
        ? model.pricing.noCachedInputPrice === true
          ? 'With caching: the vendor publishes no cached price'
          : 'With caching: no cached price on file'
        : example.cached.saving <= 0
          ? 'Caching saves nothing at these prices'
          : `With caching about <strong>${escapeHtml(formatMoney(example.cached.perMonth))}</strong> (${percent(example.cached.saving)})`;
  const batch = example.batch
    ? `With batch <strong>${escapeHtml(formatMoney(example.batch.perMonth))}</strong> (${percent(example.batch.saving)})`
    : example.profile.notForBatch
      ? `Batch: ${escapeHtml(example.profile.notForBatch)}`
      : batchState === 'none'
        ? 'Batch: the vendor offers no batch discount'
        : 'Batch: no batch rate on file';
  return `<ul class="ways" aria-label="${escapeHtml(`Cheaper ways to run it on ${model.displayName}`)}"><li>${caching}</li><li>${batch}</li></ul>`;
}

// ---------------------------------------------------------------- comparisons

/** The answer to a "which is cheaper" page, in a box of its own under the title. */
export function verdictCard(text: string): string {
  return `<div class="card pair-verdict">
          <p class="pair-verdict__label">Verdict</p>
          <p class="pair-verdict__text">${escapeHtml(text)}</p>
        </div>`;
}

/** The two models side by side, each with its price and what the verdict means for it. */
export function pairCards(page: ComparisonPage, leftUrl: string, rightUrl: string): string {
  const card = (model: Model, pricing: Pricing, { label, tone }: PairLabel, url: string) => `          <li>
            <h2><a href="${escapeHtml(url)}">${escapeHtml(model.displayName)}</a></h2>
            <p class="pair__rate">${escapeHtml(rateFigure(pricing.input))} <span>in</span></p>
            <p class="pair__rate">${escapeHtml(rateFigure(pricing.output))} <span>out</span></p>
            <p class="pair__label" data-tone="${tone}">${escapeHtml(label)}</p>
          </li>`;
  return `<ul class="pair">
${card(page.left, page.leftEffective, page.headline.left, leftUrl)}
${card(page.right, page.rightEffective, page.headline.right, rightUrl)}
        </ul>
        <p class="unit pair__unit">USD per 1M tokens, standard tier</p>`;
}

/** The monthly bills of a pair, without and with caching, and the switch between them. */
export function pairBills(page: ComparisonPage): string {
  const { left, right } = page;
  const table = (
    basis: 'list' | 'cache',
    caption: string,
  ) => `          <table class="bills" data-basis="${basis}">
            <caption class="unit cap">${caption}</caption>
            <thead><tr><th>Workload</th><th class="num">${escapeHtml(left.displayName)}</th><th class="num">${escapeHtml(right.displayName)}</th><th class="num">Difference</th></tr></thead>
            <tbody>
${page.rows
  .map((row) => {
    const bill = basis === 'list' ? row : row.cached;
    const winner = bill.cheaper === 'left' ? left : right;
    const cell = (side: 'left' | 'right') =>
      `<td class="num bill${bill.cheaper === side ? ' save' : ''}">${escapeHtml(formatMoney(bill[side]))}</td>`;
    return `              <tr>
                <th scope="row">${escapeHtml(row.profile.label)}<span class="unit">${escapeHtml(row.profile.summary)}</span></th>
                ${cell('left')}
                ${cell('right')}
                <td class="num bills__gap">${bill.cheaper === 'tie' ? 'The same' : `${escapeHtml(winner.displayName)} saves ${escapeHtml(formatMoney(bill.difference))} a month`}</td>
              </tr>`;
  })
  .join('\n')}
            </tbody>
          </table>`;

  const priced = [
    { model: left, pricing: page.leftEffective },
    { model: right, pricing: page.rightEffective },
  ].filter((side) => side.pricing.cachedInput !== undefined);
  // With no cached price on either side there is nothing to switch to.
  const today = [left, right].some(
    (model, index) => [page.leftEffective, page.rightEffective][index] !== model.pricing,
  )
    ? ', at today’s promotional prices'
    : '';
  const plain = `USD a month, ${BEFORE_DISCOUNTS}${today}`;
  if (priced.length === 0) {
    return `<div class="card tablewrap" tabindex="0">
${table('list', plain)}
        </div>
        <p class="muted">No prompt caching and no batch discount on either side: ${left.pricing.noCachedInputPrice === true && right.pricing.noCachedInputPrice === true ? 'neither vendor publishes a cached price for these models' : 'no cached price is on file for either model'}. Both figures assume 30 days a month.</p>`;
  }
  const missing = priced.length === 2 ? '' : (priced[0]!.model === left ? right : left).displayName;
  return `<div class="card tablewrap bill-switch" tabindex="0">
          <fieldset class="switch">
            <legend class="visually-hidden">Which bill to show</legend>
            <label><input type="radio" name="bill-basis" value="list" checked /><span>Without caching</span></label>
            <label><input type="radio" name="bill-basis" value="cache" /><span>With caching</span></label>
          </fieldset>
${table('list', plain)}
${table('cache', `USD a month with prompt caching${today}`)}
        </div>
        <p class="muted">No prompt caching and no batch discount on either side in the first set of bills, so the comparison is like for like. ${escapeHtml(cachingBasis([page.leftEffective, page.rightEffective]))} A one-shot job has nothing to reuse.${missing ? ` No cached price is on file for ${escapeHtml(missing)}, so its bill does not change.` : ''} Both figures assume 30 days a month.</p>`;
}

// --------------------------------------------------------- tables on a phone

/** How many rows of a long price list a phone shows before "Show all". */
export const PHONE_ROWS = 25;

/**
 * A long list and the control that opens it on a phone. Every row is in the
 * page either way; the stylesheet folds the rest, and only on a narrow screen
 * in a browser that can unfold them again.
 */
export function longList(table: string, count: number, noun: string): string {
  if (count <= PHONE_ROWS + 5) return table;
  return `<div class="long">
        ${table}
          <label class="show-all"><input type="checkbox" class="visually-hidden" /><span class="show-all__more">Show all ${count} ${escapeHtml(noun)}</span><span class="show-all__less">Show the first ${PHONE_ROWS}</span></label>
        </div>`;
}

/**
 * Restates what each part of a table is, for the tables the stylesheet lays out
 * as rows or boxes on a phone. A browser that sees `display: grid` on a `<tr>`
 * stops telling a screen reader it is a table; the roles put that back.
 */
export function withTableRoles(html: string): string {
  return html.replace(/<table class="(?:rows|rates|bills)\b[\s\S]*?<\/table>/g, (table) =>
    table
      .replace('<table ', '<table role="table" ')
      .replace(/<(thead|tbody)(?=[\s>])/g, '<$1 role="rowgroup"')
      .replace(/<tr(?=[\s>])/g, '<tr role="row"')
      .replace(/<td(?=[\s>])/g, '<td role="cell"')
      .replace(/<th scope="row"/g, '<th role="rowheader" scope="row"')
      .replace(/<th(?=>| class)/g, '<th role="columnheader"'),
  );
}

const HALF_YEAR_MS = 183 * 86_400_000;

/**
 * A day in a price list, "Jan 6", which never breaks across two lines. The year
 * is added when the day is more than half a year from the build, where "Jan 6"
 * could be read as either of two.
 */
export function listDay(iso: string, today: string): string {
  const far = Math.abs(Date.parse(iso) - Date.parse(today.slice(0, 10))) > HALF_YEAR_MS;
  const day = formatDay(iso);
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml(far ? day : day.replace(/, \d{4}$/, ''))}</time>`;
}

/** "Vendor page ✓ Dec 28", the line under each model in a price list. A feed
 *  price links to the note on the model's own page about where it came from. */
export function checkedCell(check: PriceCheck, today: string, modelUrl: string): string {
  const url = check.onVendorPage ? check.url : `${modelUrl}#source`;
  const words = check.onVendorPage ? 'Vendor page' : 'Public price feed';
  const source = url
    ? `<a href="${escapeHtml(url)}"${check.onVendorPage ? ' rel="nofollow noopener"' : ''}>${words}</a>`
    : words;
  return `<span class="checked">${source}${check.onVendorPage ? ` ${TICK}` : ','} ${listDay(check.on, today)}</span>`;
}

/** "Intro price until Jan 6", ahead of the check date. */
export function promoTag(model: Model, effective: Pricing, today: string): string {
  return effective === model.pricing || !model.pricing.intro
    ? ''
    : `<span class="tag-promo">Intro price</span> <span class="checked">until ${listDay(model.pricing.intro.until, today)}</span> &middot; `;
}
