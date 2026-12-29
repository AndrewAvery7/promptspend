/**
 * Prices inside articles that do not go stale.
 *
 * An article's prices were typed by hand, so "December 2026 Prices" was out of
 * date within days and nothing noticed. An article can now ask for a table on a
 * line of its own, and the build fills it in from the catalog every morning:
 *
 *   [[prices: gpt-6-luna, claude-haiku-5-5]]   these models, in this order
 *   [[cheapest: 10]]                           the lowest blended list prices
 *   [[cheapest-by-lab: amazon, openai]]        each lab's cheapest, with the
 *                                              cost of 10,000 typical requests
 *   [[promotions]]                             every introductory price in
 *                                              force today, with its last day
 *
 *   [[coding-day: gpt-6.2-sol, ...]]           one coding session, a day of ten
 *                                              and a working month, per model
 *   [[turns: gpt-6.2-sol | 1, 10, 40]]         one chat at each length
 *   [[pairs: a vs b, c vs d]]                  two models side by side, with
 *                                              which one costs less
 *
 * A figure inside a sentence is asked for the same way, so no price in the prose
 * has to be typed either:
 *
 *   {{input gpt-6.2-sol}}  {{output gpt-6.2-sol}}  {{long-input gpt-6.2-sol}}
 *   {{session gpt-6.2-sol}}  {{session-cached gpt-6.2-sol}}  {{day gpt-6.2-sol}}
 *   {{date}}               the day the prices are for
 *
 * Each table says when its prices were checked and links every model. The prose
 * around it stays hand-written, so `articleWarnings` reads that: the build says
 * so when an article names a model that has been retired, or an offer whose end
 * date has passed.
 *
 * The monthly price reports are left out of both. They describe a month that is
 * over, and are right to name what has since been retired.
 */
import { conversationCost, SUGGESTED_CACHE_SHARE, type Workload } from '../engine/cost';
import { formatCount, formatMoney } from '../engine/format';
import type { Model } from '../pricing/types';
import { offPeak, ratePhrase } from './figures';
import { WORKLOAD_PROFILES } from './workloads';

/** What the build knows about one model, for a row. */
export interface PricedModel {
  model: Model;
  provider: string;
  /** Path of its page, when it has one. */
  path: string | undefined;
  /** Three parts input to one part output, at the standard list price. */
  blended: number;
}

/** A typical request in these articles: 2,000 tokens in and 500 out. */
const TYPICAL = { requests: 10_000, input: 2_000, output: 500 };

const DIRECTIVE =
  /^\[\[(prices|cheapest|cheapest-by-lab|promotions|coding-day|turns|pairs)(?::\s*(.+?))?\]\][ \t]*$/gm;

const money = (value: number): string => {
  const text = String(Number(value.toPrecision(6)));
  return `$${/^\d+(\.\d)?$/.test(text) ? value.toFixed(2) : text}`;
};

const longDate = (isoDate: string): string =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  );

function table(rows: readonly PricedModel[], withBill: boolean): string {
  const dates = rows.map((row) => row.model.provenance.lastVerified).sort();
  const same = dates[0] === dates.at(-1);
  const head = [
    'Model',
    'Lab',
    'Input $/M',
    'Output $/M',
    ...(withBill ? ['10,000 requests'] : ['Blended $/M']),
    ...(same ? [] : ['Checked']),
  ];
  const lines = rows.map(({ model, provider, path, blended }) => {
    const { input, output } = model.pricing;
    const bill = (TYPICAL.requests * (TYPICAL.input * input + TYPICAL.output * output)) / 1e6;
    return [
      path ? `[${model.displayName}](${path})` : model.displayName,
      provider,
      money(input),
      money(output),
      withBill ? `$${bill.toFixed(2)}` : money(Number(blended.toFixed(3))),
      ...(same ? [] : [model.provenance.lastVerified]),
    ];
  });
  const rule = head.map((name) => (/\$|requests/.test(name) ? '---:' : '---'));
  const row = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  // One date when every row was checked that day; otherwise each row carries
  // its own, so the caption never claims a check that did not happen.
  const caption = same
    ? `**Live prices, checked ${longDate(dates[0]!)}.**`
    : '**Live prices.** Each row shows the day its price was last checked.';
  return `${caption} Standard list prices in US dollars per million tokens, updated here every morning.\n\n${[
    row(head),
    row(rule),
    ...lines.map(row),
  ].join('\n')}`;
}

/** The introductory prices in force on a day, cheapest first. */
function promotions(current: readonly PricedModel[], today: string): string {
  const running = current
    .flatMap((row) => {
      const { intro } = row.model.pricing;
      return intro && intro.until >= today ? [{ ...row, intro }] : [];
    })
    .sort((a, b) => 3 * a.intro.input + a.intro.output - (3 * b.intro.input + b.intro.output));
  if (running.length === 0) return `No introductory prices are in force as of ${longDate(today)}.`;
  const lines = running.map(({ model, provider, path, intro }) => {
    const { input, output } = model.pricing;
    const name = path ? `[${model.displayName}](${path})` : model.displayName;
    return `| ${name} | ${provider} | ${money(intro.input)} / ${money(intro.output)} | ${money(input)} / ${money(output)} | ${longDate(intro.until)} |`;
  });
  return `**Introductory prices in force on ${longDate(today)}.** US dollars per million tokens, input / output, updated here every morning.\n\n${[
    '| Model | Lab | Price now | Price after | Last day |',
    '| --- | --- | ---: | ---: | --- |',
    ...lines,
  ].join('\n')}`;
}

const CODING: Workload = WORKLOAD_PROFILES.find((profile) => profile.id === 'coding-agent')!.workload;
/** What the articles call a day's work and a month's. */
const SESSIONS_A_DAY = 10;
const WORK_DAYS = 22;
/** The chat the length table prices: a modest assistant with short messages. */
const CHAT: Omit<Workload, 'turns'> = { systemTokens: 1_000, userTokens: 200, outputTokens: 400 };

const nameOf = ({ model, path }: PricedModel): string =>
  path ? `[${model.displayName}](${path})` : model.displayName;

const markdownTable = (head: readonly string[], rule: readonly string[], rows: readonly string[][]): string =>
  [head, rule, ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n');

function codingCost(model: Model, today: string, cached: boolean): number {
  return conversationCost(model, CODING, {
    asOf: new Date(`${today}T12:00:00Z`),
    cachedInputShare: cached ? SUGGESTED_CACHE_SHARE : 0,
  }).total;
}

/** A line under a table for each model in it whose price depends on the time of day. */
function peakNotes(rows: readonly PricedModel[]): string {
  return rows
    .flatMap(({ model }) => {
      const hours = offPeak(model.pricing);
      return hours
        ? [
            `\n\n${model.displayName} is at its peak-hour price. It costs ${hours.percentOff}% less at other times.`,
          ]
        : [];
    })
    .join('');
}

function codingDay(rows: readonly PricedModel[], today: string): string {
  const priced = rows
    .map((row) => ({
      row,
      full: codingCost(row.model, today, false),
      cached: codingCost(row.model, today, true),
    }))
    .sort((a, b) => a.cached - b.cached);
  return `**Worked out from the prices of ${longDate(today)}**, and again every morning. A day is ${SESSIONS_A_DAY} sessions and a month is ${WORK_DAYS} working days. The last three columns read ${SUGGESTED_CACHE_SHARE * 100}% of the input from cache and include one charge for writing it where the vendor publishes one.\n\n${markdownTable(
    ['Model', 'One session, no caching', 'One session, cached', 'A day', 'A month'],
    ['---', '---:', '---:', '---:', '---:'],
    priced.map(({ row, full, cached }) => [
      nameOf(row),
      formatMoney(full),
      formatMoney(cached),
      formatMoney(cached * SESSIONS_A_DAY),
      formatMoney(cached * SESSIONS_A_DAY * WORK_DAYS),
    ]),
  )}${peakNotes(rows)}`;
}

function turnsTable(row: PricedModel, lengths: readonly number[], today: string): string {
  const lines = lengths.map((turns) => {
    const cost = conversationCost(row.model, { ...CHAT, turns }, { asOf: new Date(`${today}T12:00:00Z`) });
    return [
      formatCount(turns),
      formatCount(cost.inputTokens),
      formatCount(cost.outputTokens),
      formatMoney(cost.total),
      formatMoney(cost.total / turns),
    ];
  });
  return `**One chat on ${nameOf(row)}, at the prices of ${longDate(today)}.** ${formatCount(CHAT.systemTokens)} tokens of instructions, questions of ${CHAT.userTokens} tokens, answers of ${CHAT.outputTokens}, no caching.\n\n${markdownTable(
    ['Questions in the chat', 'Tokens read', 'Tokens written', 'Cost of the chat', 'Cost per question'],
    ['---:', '---:', '---:', '---:', '---:'],
    lines,
  )}`;
}

function pairsTable(pairs: readonly (readonly [PricedModel, PricedModel])[]): string {
  const rates = ({ model }: PricedModel): string =>
    `${ratePhrase(model.pricing.input)} / ${ratePhrase(model.pricing.output)}`;
  const verdict = (a: PricedModel, b: PricedModel): string => {
    const input = Math.sign(a.model.pricing.input - b.model.pricing.input);
    const output = Math.sign(a.model.pricing.output - b.model.pricing.output);
    if (input === 0 && output === 0) return 'Same price';
    if (input * output < 0) return 'Depends on the mix';
    return `${(input + output < 0 ? a : b).model.displayName}`;
  };
  const dates = pairs
    .flat()
    .map((row) => row.model.provenance.lastVerified)
    .sort();
  const checked =
    dates[0] === dates.at(-1)
      ? `checked ${longDate(dates[0]!)}`
      : `checked between ${longDate(dates[0]!)} and ${longDate(dates.at(-1)!)}`;
  return `**Live prices, ${checked}.** Dollars per million tokens, input / output, updated here every morning.\n\n${markdownTable(
    ['Claude', 'Price', 'GPT', 'Price', 'Costs less'],
    ['---', '---:', '---', '---:', '---'],
    pairs.map(([a, b]) => [nameOf(a), rates(a), nameOf(b), rates(b), verdict(a, b)]),
  )}`;
}

const INLINE = /\{\{(date|input|output|long-input|session|session-cached|day)(?: ([^}\s]+))?\}\}/g;

/** The figures asked for inside sentences. */
function fillFigures(body: string, models: readonly PricedModel[], file: string, today: string): string {
  const filled = body.replace(INLINE, (request, kind: string, id: string | undefined) => {
    if (kind === 'date') return longDate(today);
    if (!id) throw new Error(`${file}: ${request} needs a model`);
    const model = models.find((row) => row.model.id === id)?.model;
    // As with the tables: a model that has left must not stop the day's prices.
    if (!model) return 'a price no longer listed';
    if (kind === 'input') return ratePhrase(model.pricing.input);
    if (kind === 'output') return ratePhrase(model.pricing.output);
    if (kind === 'long-input') return ratePhrase(model.pricing.longContext?.input ?? model.pricing.input);
    const each = codingCost(model, today, kind !== 'session');
    // $0.300 is right in a column of figures and odd in a sentence.
    return formatMoney(kind === 'day' ? each * SESSIONS_A_DAY : each).replace(/(\.\d\d)0$/, '$1');
  });
  const left = /\{\{[^}]*\}\}/.exec(filled);
  if (left) throw new Error(`${file}: ${left[0]} is not a figure the build knows`);
  return filled;
}

/** The article with every table request filled in. Throws on one that cannot
 *  be, so a typo fails the build instead of publishing an empty space. */
export function fillPriceTables(
  body: string,
  models: readonly PricedModel[],
  file: string,
  today: string,
): string {
  const current = models
    .filter(({ model }) => model.status === 'current' && model.specialty === undefined)
    .sort((a, b) => a.blended - b.blended || a.model.id.localeCompare(b.model.id));
  return fillFigures(body, models, file, today).replace(
    DIRECTIVE,
    (line, kind: string, argument: string = '') => {
      if (kind === 'promotions') return promotions(current, today);
      if (kind === 'turns') {
        const [id = '', lengths = ''] = argument.split('|').map((part) => part.trim());
        const row = models.find(({ model }) => model.id === id);
        const counts = lengths.split(',').map(Number);
        if (counts.some((n) => !Number.isInteger(n) || n < 1))
          throw new Error(`${file}: ${line} needs lengths`);
        return row ? turnsTable(row, counts, today) : '';
      }
      if (kind === 'pairs') {
        const pairs = argument.split(',').flatMap((pair) => {
          const [a, b] = pair.split(' vs ').map((id) => models.find(({ model }) => model.id === id.trim()));
          return a && b ? [[a, b] as const] : [];
        });
        if (pairs.length === 0) throw new Error(`${file}: ${line} names no pair in the catalog`);
        return pairsTable(pairs);
      }
      const names = argument.split(',').map((name) => name.trim());
      if (kind === 'cheapest') {
        const count = Number(argument);
        if (!Number.isInteger(count) || count < 1) throw new Error(`${file}: ${line} needs a whole number`);
        return table(current.slice(0, count), false);
      }
      const rows = names.flatMap((name) => {
        const row =
          kind === 'prices' || kind === 'coding-day'
            ? models.find(({ model }) => model.id === name)
            : current.find(({ model }) => model.providerId === name);
        if (row) return [row];
        // A model can leave the catalog, or a lab its last current model, on any
        // morning; that must drop a row, not stop the day's prices publishing.
        if (models.some(({ model }) => model.providerId === name)) return [];
        throw new Error(`${file}: ${line} names "${name}", which is not in the catalog`);
      });
      if (kind === 'coding-day') return codingDay(rows, today);
      return table(
        kind === 'cheapest-by-lab' ? [...rows].sort((a, b) => a.blended - b.blended) : rows,
        kind !== 'prices',
      );
    },
  );
}

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const DATED = new RegExp(`\\b(${MONTHS}) (\\d{1,2}), (\\d{4})`, 'g');
/** Words that make a date in the same sentence or table row an offer's end. */
const OFFER =
  /\b(promo(tion(al)?)?s?|introductory|offers?|discount(ed)?|half[- ]price|until|through|ends?)\b/i;

/** What a person should look at again in an article's own words. */
export function articleWarnings(
  body: string,
  models: readonly Pick<Model, 'displayName' | 'status'>[],
  today: string,
): string[] {
  const warnings: string[] = [];
  // Links reduced to their words, and wrapped lines joined back into sentences.
  const text = body.replace(/\]\([^)]*\)/g, ']').replace(/([^\n|])\n(?=[^\n|#>*-])(?!\d+\. )/g, '$1 ');
  const passages = text.split(/\n|(?<=[.!?])\s+(?=[A-Z])/);
  // A sentence that says the model is gone is not out of date.
  const unaware = passages
    .filter((passage) => !/\b(retired|shut down|discontinued)\b/i.test(passage))
    .join('\n');
  const live = models.filter((model) => model.status !== 'deprecated').map((model) => model.displayName);
  for (const { displayName, status } of models) {
    if (status !== 'deprecated' || live.includes(displayName)) continue;
    // Longer live names are blanked first: "GPT-5" is not named by "GPT-5 Pro".
    const rest = live
      .filter((name) => name.includes(displayName))
      .reduce((kept, name) => kept.split(name).join(' '), unaware);
    const escaped = displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const named = new RegExp(`(?<![\\p{L}\\p{N}.-])${escaped}(?![\\p{L}\\p{N}]|[.-]\\p{N})`, 'u').test(rest);
    if (named) warnings.push(`names ${displayName}, which has been retired`);
  }
  // A table row carries no words of its own: its header says what its date is.
  let header = '';
  for (const passage of passages) {
    if (!passage.startsWith('|')) header = '';
    else if (header === '') header = passage;
    if (!OFFER.test(passage) && !OFFER.test(header)) continue;
    for (const [date] of passage.matchAll(DATED)) {
      const iso = new Date(`${date} UTC`).toISOString().slice(0, 10);
      if (iso < today && !/\b(ended|was|were|had|confirmed|published|read|checked)\b/i.test(passage)) {
        warnings.push(`describes an offer dated ${date}, which has passed: "${passage.trim().slice(0, 90)}"`);
      }
    }
  }
  return [...new Set(warnings)];
}
