/** What a bill check says, as text and tables ready to be drawn. */
import { formatMoney, formatTokens } from '../engine/format';
import { effectivePricing, promoAssumption } from '../engine/cost';
import type { Catalog } from '../pricing/catalog';
import { checkUsage } from './check';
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

  const swapped = bill.lines.reduce((sum, { expected, cheapest }) => sum + (cheapest?.cost ?? expected), 0);
  if (swapped < bill.expected)
    facts.push(
      `With each model swapped for its cheapest alternative below, the same tokens come to ${formatMoney(swapped)}.`,
    );

  const tables: BillTable[] = [
    {
      caption: 'What each model should have cost',
      head: ['Model', 'Tokens', 'Expected cost', 'Cheapest alternative'],
      rows: bill.lines.map(({ model, line, tokens, expected, cheapest }) => [
        `${model.displayName}${line.batch ? ' (batch)' : ''}`,
        formatTokens(tokens).replace(' tok', ''),
        formatMoney(expected),
        cheapest ? `${cheapest.model.displayName}, ${formatMoney(cheapest.cost)}` : 'None cheaper',
      ]),
    },
  ];
  if (bill.alternatives.length > 0)
    tables.push({
      caption: 'The same tokens, all on one other model',
      head: ['Model', 'Cost', 'Difference'],
      rows: bill.alternatives.map(({ model, cost }) => [
        model.displayName,
        formatMoney(cost),
        `${formatMoney(bill.expected - cost)} less`,
      ]),
    });

  return {
    heading: incomplete
      ? `Incomplete total: ${formatMoney(bill.expected)} for the part we could price`
      : `At today’s list prices this comes to ${usage.sure === 'exact' ? '' : `${usage.sure} `}${formatMoney(bill.expected)}`,
    verdict:
      billed === null
        ? null
        : incomplete
          ? `${charged(billed, usage)}. We cannot compare the two, because this total leaves some usage out.`
          : compared(billed, bill.expected, usage),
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
      ...bill.lines
        .filter((line) => line.notes.length > 0)
        .map(({ model, notes }) => `${model.displayName}: ${notes.join('; ')}.`),
    ],
  };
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

function compared(billed: number, expected: number, usage: ParsedUsage): string {
  const gap = billed - expected;
  const said = charged(billed, usage);
  if (Math.abs(gap) <= Math.max(expected * CLOSE, 0.01)) return `${said}. The two agree.`;
  return gap > 0
    ? `${said}, ${formatMoney(gap)} more than that. Common reasons: tax, web searches and other tools, a faster or regional service, long prompts at a higher price, or a price that has dropped since.`
    : `${said}, ${formatMoney(-gap)} less than that. Common reasons: credits, a negotiated discount, a free allowance, or a price that has gone up since.`;
}
