/** What a bill check says, as text and tables ready to be drawn. */
import { formatDay, formatGap, formatMoney, formatTokens } from '../engine/format';
import { effectivePricing, promoAssumption } from '../engine/cost';
import type { Catalog } from '../pricing/catalog';
import { amountsThatAddUp, printedValue, type PrintedAmount } from './add-up';
import { checkUsage, type Alternative, type CheckedBill } from './check';
import { readNumber } from './number';
import type { ParsedUsage } from './parse';

export interface BillAnswers {
  /** As typed: both are optional. */
  billed: string;
  days: string;
}

export interface BillTable {
  caption: string;
  head: string[];
  rows: string[][];
}

export interface BillReport {
  heading: string;
  /** The comparison with what was charged, when there is one. */
  verdict: string | null;
  facts: string[];
  tables: BillTable[];
  notes: string[];
}

/** Within this much of each other, two bills agree. */
const CLOSE = 0.02;
/** Rows named one by one before the rest are only counted. */
const NAMED = 5;

export function billReport(
  catalog: Catalog,
  usage: ParsedUsage,
  answers: BillAnswers,
  now = new Date(),
): BillReport {
  const bill = checkUsage(catalog, usage, now);
  if (bill.lines.length === 0)
    return {
      heading: 'Nothing could be priced',
      verdict: null,
      facts: [
        `None of these models are in our price list: ${bill.unknown.join(', ')}.`,
        ...leftOut(usage),
        ...usage.notes,
      ],
      tables: [],
      notes: [],
    };

  const typedBill = readNumber(answers.billed);
  const typedDays = readNumber(answers.days);
  const billed = Number.isFinite(typedBill) ? typedBill : usage.billed;
  const days = typedDays >= 1 ? typedDays : usage.days;
  const incomplete = usage.unread.length > 0 || usage.gaps.length > 0 || bill.unknown.length > 0;
  const facts = [...leftOut(usage), ...usage.gaps, ...usage.notes];
  for (const [text, value] of [
    [answers.billed, typedBill],
    [answers.days, typedDays],
  ] as const)
    if (text.trim() && !(value > 0))
      facts.push(`We could not read “${text.trim().slice(0, 20)}” as a number.`);
  if (days !== null) {
    const span = days === 1 ? 'one day' : `${Math.round(days)} days`;
    facts.push(
      `This covers ${span}. At this rate, 30 days come to ${incomplete ? 'at least ' : ''}${formatMoney((bill.expected / days) * 30)}.`,
    );
  }
  if (bill.unknown.length > 0)
    facts.push(`Not in the total, because we do not list them: ${bill.unknown.join(', ')}.`);

  const lineCosts = amountsThatAddUp(
    bill.lines.map(({ expected }) => expected),
    bill.expected,
  );
  /**
   * "about " when the amounts in the table, added up, miss this figure: each
   * alternative prints to its own precision, so only the bill's rows are made to add up.
   */
  const about = (figure: number, costOf: (other: Alternative) => number): string => {
    const sum = bill.lines.reduce((so, { cheapest }, at) => {
      const row = lineCosts[at]!;
      return so + (cheapest ? beside(costOf(cheapest), row).value : row.value);
    }, 0);
    return Math.abs(sum - printedValue(figure)) < 1e-9 ? '' : 'about ';
  };
  const swapped = bill.lines.reduce((sum, { expected, cheapest }) => sum + (cheapest?.cost ?? expected), 0);
  const swappedAfter = bill.lines.reduce(
    (sum, { expected, cheapest }) => sum + (cheapest?.promo?.after ?? cheapest?.cost ?? expected),
    0,
  );
  if (swapped < bill.expected)
    facts.push(
      `With each model swapped for its cheapest alternative below, the same tokens come to ${about(swapped, ({ cost }) => cost)}${formatMoney(swapped)}${
        swappedAfter > swapped
          ? ` today, and ${about(swappedAfter, ({ cost, promo }) => promo?.after ?? cost)}${formatMoney(swappedAfter)} once the promotional prices marked there end`
          : ''
      }.`,
    );
  const tierCosts = amountsThatAddUp(
    bill.tiers.map(({ expected }) => expected),
    bill.expected,
  );
  const tier = tierNote(bill, tierCosts);
  const verdict =
    billed === null
      ? null
      : incomplete
        ? `${charged(billed, usage)}. We cannot compare the two, because this total leaves some usage out.`
        : compared(billed, bill.expected, usage, tier);
  // In the comparison when less was charged, since it is the likeliest reason; otherwise on its own.
  if (tier && !verdict?.includes(tier)) facts.unshift(tier);

  const tables: BillTable[] = [
    {
      caption: 'What each model should have cost',
      head: ['Model', 'Tokens', 'Expected cost', 'Cheapest alternative'],
      rows: bill.lines.map(({ model, line, tokens, cheapest }, at) => [
        `${model.displayName}${line.batch ? ' (batch)' : ''}`,
        formatTokens(tokens).replace(' tok', ''),
        lineCosts[at]!.text,
        cheapest ? `${cheapest.model.displayName}, ${priceOf(cheapest, lineCosts[at])}` : 'None cheaper',
      ]),
    },
  ];
  if (bill.tiers.length > 0)
    tables.push({
      caption: 'The same total, by OpenAI service tier',
      head: ['Service tier', 'At list price'],
      rows: bill.tiers.map(({ name }, at) => [name, tierCosts[at]!.text]),
    });
  if (bill.alternatives.length > 0)
    tables.push({
      caption: 'The same tokens, all on one other model',
      head: ['Model', 'Cost', 'Difference'],
      rows: bill.alternatives.map((other) => [
        other.model.displayName,
        priceOf(other),
        `${formatGap(bill.expected, other.cost)} less${
          other.promo ? `, then ${formatGap(bill.expected, other.promo.after)} less` : ''
        }`,
      ]),
    });

  return {
    heading: incomplete
      ? `Incomplete total: ${formatMoney(bill.expected)} for the part we could price`
      : `At today’s list prices this comes to ${usage.sure === 'exact' ? '' : `${usage.sure} `}${formatMoney(bill.expected)}`,
    verdict,
    facts,
    tables,
    notes: [
      'An alternative is a current model we score at least as capable. That score is a rough estimate, not a test of your work, and another model may count the same text as more or fewer tokens.',
      ...bill.lines
        .filter(({ model }) => effectivePricing(model.pricing, now) !== model.pricing)
        .map(
          ({ model }) =>
            `${promoAssumption(model)} Usage from before the promotion was billed at another price.`,
        ),
      // Once each: a model billed at two tiers has two lines.
      ...new Set(
        bill.lines
          .filter((line) => line.notes.length > 0)
          .map(({ model, notes }) => `${model.displayName}: ${notes.join('; ')}.`),
      ),
    ],
  };
}

/**
 * An alternative's cost as it prints beside `row`, the amount it replaces. It is
 * only offered when it costs less, so it never prints as more: $1.30 next to a
 * $1.40 row printed "$1" says "$1" too.
 */
function beside(dollars: number, row: PrintedAmount): PrintedAmount {
  const value = printedValue(dollars);
  return row.value > 0 && value > row.value ? row : { text: formatMoney(dollars), value };
}

/** What an alternative costs, and what it goes to when a promotional price ends. */
function priceOf({ cost, promo }: Alternative, row?: PrintedAmount): string {
  const print = (dollars: number): string => (row ? beside(dollars, row).text : formatMoney(dollars));
  return `${print(cost)}${
    promo ? ` (promotional price until ${formatDay(promo.until)}; then ${print(promo.after)})` : ''
  }`;
}

/** Tiers priced here as they are billed: standard rates, or the batch rates we hold. */
const PRICED_TIERS = new Set(['default', 'standard', 'batch', 'flex']);

/**
 * What rows on another service tier mean for the total, which stays at list
 * price: OpenAI's own page (help.openai.com, article 10306912, read 2026-12-30)
 * says tokens it gives free for shared data show under a "data sharing
 * incentive tier" in the usage and not as a cost. It does not name the value
 * the export writes, so this says what the page says and lets the reader judge.
 */
function tierNote({ tiers, expected }: CheckedBill, printed: PrintedAmount[]): string | null {
  const said: string[] = [];
  for (const [at, { name, expected: cost }] of tiers.entries()) {
    if (PRICED_TIERS.has(name) || cost === 0) continue;
    // The figures in the table by tier, so the note and the table cannot disagree.
    const amount = printed[at]!.text;
    const left = printedValue(expected) - printed[at]!.value;
    // Nothing left as printed: every other tier is free, or says "under $1" itself.
    const others = printed.filter((row, other) => other !== at && row.text !== '$0');
    const rest = left > 0 ? formatMoney(left) : (others[0]?.text ?? '$0');
    said.push(
      name === 'incentivized-tier'
        ? `${amount} of the ${formatMoney(expected)} is on rows OpenAI marks “${name}”. OpenAI’s help pages say the free daily tokens it gives for sharing data are listed under an incentive tier and are not charged. Without those rows the total is ${rest}.`
        : `${amount} of the ${formatMoney(expected)} is on rows OpenAI marks “${name}”. We priced them at standard rates, and OpenAI may charge another price for that tier.`,
    );
  }
  return said.length > 0 ? said.join(' ') : null;
}

/** The rows the total does not have, and what was wrong with each. */
function leftOut({ unread }: ParsedUsage): string[] {
  if (unread.length === 0) return [];
  const named = unread.slice(0, NAMED).map(({ where, why }) => `${where} (${why})`);
  const more = unread.length - named.length;
  return [
    `${unread.length === 1 ? 'One row' : `${unread.length} rows`} could not be read with certainty and ${unread.length === 1 ? 'is' : 'are'} not in the total: ${named.join('; ')}${more > 0 ? `; and ${more} more` : ''}. Correct ${unread.length === 1 ? 'it' : 'them'} and check again.`,
  ];
}

const charged = (billed: number, { source }: ParsedUsage): string =>
  `${source === 'ccusage' ? 'ccusage worked out' : 'You were charged'} ${formatMoney(billed)}`;

function compared(billed: number, expected: number, usage: ParsedUsage, tier: string | null): string {
  const gap = billed - expected;
  const said = charged(billed, usage);
  if (Math.abs(gap) <= Math.max(expected * CLOSE, 0.01)) return `${said}. The two agree.`;
  return gap > 0
    ? `${said}, ${formatGap(billed, expected)} more than that. Common reasons: tax, web searches and other tools, a faster or regional service, long prompts at a higher price, or a price that has dropped since.`
    : `${said}, ${formatGap(billed, expected)} less than that. ${tier ? `${tier} Other common reasons` : 'Common reasons'}: credits, a negotiated discount, a free allowance, or a price that has gone up since.`;
}
