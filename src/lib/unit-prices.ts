/**
 * Prices that are not per text token: speech by the minute, the character or
 * the audio token, and re-ranking by the search or the token. Kept in
 * `data/speech-and-reranking.json`, never in the text, image or video catalogs.
 *
 * Shared by the pages (`src/lib/seo/speech-pages.ts`) and the script that
 * redraws their bills (`src/chrome/unit-price-calculator.ts`), so the figure
 * drawn at build time and the one drawn in the browser are the same sum.
 */
import { formatListPrice, formatMoney } from './engine/format';

export type Rate =
  | { per: 'minute'; usd: number; tiers?: readonly Tier[] }
  | { per: 'hour' | '1K characters' | '1M characters' | '1M tokens'; usd: number }
  /** Text in and speech out, each per 1M tokens, with the vendor's own tokens per second of speech. */
  | { per: 'audio tokens'; textIn: number; audioOut: number; tokensPerSecond: number }
  /**
   * One unit covers a question and up to `documents` documents. With
   * `chunkTokens`, a longer document counts as several. With `cutAtTokens`,
   * the vendor reads no further than that unless told to.
   */
  | { per: '1K searches'; usd: number; documents: number; chunkTokens?: number; cutAtTokens?: number };

/** A lower price for the minutes past `above` in a month. The first ones keep the first price. */
export interface Tier {
  above: number;
  usd: number;
}

/** A price the vendor has announced, from a named day. */
export interface LaterRate {
  from: string;
  rate: Rate;
}

export interface UnitPrice {
  id: string;
  name: string;
  vendor: string;
  /** The vendor's own page, where both readings were made. */
  url: string;
  readOn: string;
  rate: Rate;
  later?: LaterRate;
  /** The same page read again by someone who did not see the first figure. */
  secondReading: { readOn: string; rate: Rate; later?: LaterRate };
  /** The vendor bills by something else and states this figure as its own estimate. */
  estimate?: true;
  /** The day the vendor shuts it down. */
  ends?: string;
  free?: string;
  note?: string;
}

export type SpeechList = 'recorded' | 'live' | 'textToSpeech' | 'reranking';

export interface NoUnitPrice {
  list: 'speechToText' | 'textToSpeech' | 'reranking';
  vendor: string;
  url: string;
  readOn: string;
  why: string;
  ends?: string;
}

export type SpeechAndReranking = Record<SpeechList, UnitPrice[]> & { noUnitPrice: NoUnitPrice[] };

export const SPEECH_LISTS: readonly SpeechList[] = ['recorded', 'live', 'textToSpeech', 'reranking'];

/** What the calculators ask for. Each page uses the fields its own units need. */
export interface Usage {
  minutes: number;
  characters: number;
  charactersPerMinute: number;
  searches: number;
  documents: number;
  documentTokens: number;
  questionTokens: number;
}

export const DEFAULT_USAGE: Usage = {
  minutes: 10_000,
  characters: 1_000_000,
  charactersPerMinute: 850,
  searches: 100_000,
  documents: 50,
  documentTokens: 300,
  questionTokens: 20,
};

/**
 * How fast a voice can plausibly speak. Outside it the box is half typed or
 * empty, and a voice billed by the audio it makes would look almost free.
 */
const CHARACTERS_PER_MINUTE = { min: 200, max: 1_500 };

/** About four characters of English to a token, for the text a speech model reads. */
const CHARACTERS_PER_TOKEN = 4;

const UNITS: Record<SpeechList, readonly Rate['per'][]> = {
  recorded: ['minute', 'hour'],
  live: ['minute', 'hour'],
  textToSpeech: ['1K characters', '1M characters', 'audio tokens'],
  reranking: ['1M tokens', '1K searches'],
};

const isPrice = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isDay = (value: unknown): boolean => /^20\d\d-\d\d-\d\d$/.test(String(value));

function isRate(rate: Rate | undefined, units: readonly Rate['per'][]): boolean {
  if (!rate || !units.includes(rate.per)) return false;
  if (rate.per === 'audio tokens')
    return isPrice(rate.textIn) && isPrice(rate.audioOut) && isPrice(rate.tokensPerSecond);
  if (!isPrice(rate.usd)) return false;
  if (rate.per === 'minute')
    return (rate.tiers ?? []).every(
      (tier, i, tiers) =>
        isPrice(tier.usd) &&
        tier.above > (tiers[i - 1]?.above ?? 0) &&
        tier.usd < (tiers[i - 1]?.usd ?? rate.usd),
    );
  return (
    rate.per !== '1K searches' ||
    (isPrice(rate.documents) &&
      [rate.chunkTokens, rate.cutAtTokens].every((tokens) => tokens === undefined || isPrice(tokens)))
  );
}

/** The same figures, whatever order the fields were written in. */
const figures = (rate: Rate | undefined, later: LaterRate | undefined): string => {
  const sorted = (value: object): string => JSON.stringify(Object.entries(value).sort());
  return `${sorted(rate ?? {})} then ${later ? `${later.from} ${sorted(later.rate)}` : 'no change'}`;
};

export function assertSpeechAndReranking(value: unknown): asserts value is SpeechAndReranking {
  const file = 'speech-and-reranking.json';
  const lists = value as Partial<SpeechAndReranking>;
  const ids = new Set<string>();
  for (const list of SPEECH_LISTS) {
    if (!lists[list]?.length) throw new Error(`${file}: ${list} has no rows`);
    for (const row of lists[list]) {
      const where = `${file}: ${row.id ?? row.name ?? `a row in ${list}`}`;
      if (!row.id || ids.has(row.id)) throw new Error(`${where} needs an id of its own`);
      ids.add(row.id);
      if (!row.name || !row.vendor || !row.url?.startsWith('https://') || !isDay(row.readOn))
        throw new Error(`${where} needs a name, a vendor, an https address and a readOn date`);
      if (!isRate(row.rate, UNITS[list])) throw new Error(`${where} has no usable price`);
      if (row.later && (!isDay(row.later.from) || !isRate(row.later.rate, UNITS[list])))
        throw new Error(`${where}: the coming price is incomplete`);
      if (row.ends !== undefined && !isDay(row.ends)) throw new Error(`${where}: ends is not a date`);
      const second = row.secondReading;
      if (!isDay(second?.readOn)) throw new Error(`${where} was read only once`);
      if (figures(row.rate, row.later) !== figures(second.rate, second.later))
        throw new Error(`${where}: the two readings differ`);
    }
  }
  for (const entry of lists.noUnitPrice ?? [])
    if (!entry.vendor || !entry.why || !entry.url?.startsWith('https://') || !isDay(entry.readOn))
      throw new Error(`${file}: ${entry.vendor ?? 'a vendor'} without a unit price is missing a field`);
}

type Dated = Pick<UnitPrice, 'rate' | 'later' | 'ends'>;

/** The price in force on a day (YYYY-MM-DD), or null once the vendor has shut the model down. */
export function rateOn(row: Dated, day: string): Rate | null {
  if (row.ends !== undefined && day >= row.ends) return null;
  return row.later && day >= row.later.from ? row.later.rate : row.rate;
}

/** The price as the vendor writes it. */
export function ratePrice(rate: Rate): string {
  if (rate.per === 'audio tokens')
    return `${formatListPrice(rate.textIn)} text in, ${formatListPrice(rate.audioOut)} audio out, per 1M tokens`;
  const unit = rate.per === '1K searches' ? '1,000 searches' : rate.per.replace('1K', '1,000');
  return `${formatListPrice(rate.usd)} per ${unit}`;
}

const count = (value: number): string => Math.round(value).toLocaleString('en-US');
const plural = (value: number, one: string): string => `${count(value)} ${one}${value === 1 ? '' : 's'}`;

/** What a month costs at a price, and the sum written out. */
export function monthlyBill(rate: Rate, usage: Usage): { usd: number; working: string } {
  const price = (usd: number): string => formatListPrice(usd);
  switch (rate.per) {
    case 'minute': {
      const steps = [{ above: 0, usd: rate.usd }, ...(rate.tiers ?? [])];
      const charged = steps
        .map(({ above, usd }, i) => ({
          usd,
          minutes: Math.max(0, Math.min(usage.minutes, steps[i + 1]?.above ?? Infinity) - above),
        }))
        .filter(({ minutes }, i) => i === 0 || minutes > 0);
      return {
        usd: charged.reduce((sum, step) => sum + step.minutes * step.usd, 0),
        working: charged.map((step) => `${count(step.minutes)} minutes × ${price(step.usd)}`).join(' + '),
      };
    }
    case 'hour':
      return {
        usd: (usage.minutes / 60) * rate.usd,
        working: `${count(usage.minutes)} minutes ÷ 60 × ${price(rate.usd)}`,
      };
    case '1K characters':
      return {
        usd: (usage.characters / 1_000) * rate.usd,
        working: `${count(usage.characters)} characters ÷ 1,000 × ${price(rate.usd)}`,
      };
    case '1M characters':
      return {
        usd: (usage.characters / 1_000_000) * rate.usd,
        working: `${count(usage.characters)} characters ÷ 1,000,000 × ${price(rate.usd)}`,
      };
    case 'audio tokens': {
      const { min, max } = CHARACTERS_PER_MINUTE;
      const pace =
        usage.charactersPerMinute > 0
          ? Math.min(max, Math.max(min, usage.charactersPerMinute))
          : DEFAULT_USAGE.charactersPerMinute;
      const minutes = usage.characters / pace;
      const audio = minutes * 60 * rate.tokensPerSecond;
      const text = usage.characters / CHARACTERS_PER_TOKEN;
      const [out, into] = [(audio / 1_000_000) * rate.audioOut, (text / 1_000_000) * rate.textIn];
      return {
        usd: out + into,
        working:
          `${count(usage.characters)} characters ÷ ${count(pace)} = ${count(minutes)} minutes of speech. ` +
          `× 60 × ${rate.tokensPerSecond} = ${count(audio)} audio tokens at ${price(rate.audioOut)} per 1M = ${formatMoney(out)}, ` +
          `plus about ${count(text)} text tokens at ${price(rate.textIn)} per 1M = ${formatMoney(into)}`,
      };
    }
    case '1M tokens': {
      const tokens = usage.searches * usage.documents * (usage.documentTokens + usage.questionTokens);
      return {
        usd: (tokens / 1_000_000) * rate.usd,
        working: `${count(usage.searches)} searches × ${plural(usage.documents, 'document')} × (${count(usage.documentTokens)} + ${count(usage.questionTokens)}) tokens = ${count(tokens)} tokens ÷ 1,000,000 × ${price(rate.usd)}`,
      };
    }
    case '1K searches': {
      const read = Math.min(usage.documentTokens, rate.cutAtTokens ?? Infinity);
      const pieces = rate.chunkTokens
        ? Math.max(1, Math.ceil((read + usage.questionTokens) / rate.chunkTokens))
        : 1;
      const units = Math.ceil((usage.documents * pieces) / rate.documents);
      return {
        usd: ((usage.searches * units) / 1_000) * rate.usd,
        working: `${count(usage.searches)} searches × ${plural(units, 'unit')} (${plural(usage.documents, 'document')}${pieces > 1 ? `, each counted as ${pieces}` : ''}, ${rate.documents} to a unit) ÷ 1,000 × ${price(rate.usd)}`,
      };
    }
  }
}

/** Every rate on the page with its bill, cheapest first. */
export function billsFor<T extends Dated>(
  rows: readonly T[],
  usage: Usage,
  day: string,
): { row: T; rate: Rate; usd: number; working: string }[] {
  return rows
    .flatMap((row) => {
      const rate = rateOn(row, day);
      return rate ? [{ row, rate, ...monthlyBill(rate, usage) }] : [];
    })
    .sort((a, b) => a.usd - b.usd);
}

/**
 * What a price already announced will do to this bill, or nothing once it is in force.
 * `from` is its day in words: the page writes it, so that the page's script does not
 * need the date code the home page also loads, which would cost the home page a file.
 */
export function laterText(row: Dated, usage: Usage, day: string, from: string): string {
  if (!row.later || day >= row.later.from) return '';
  return `From ${from}: ${ratePrice(row.later.rate)}. This bill becomes ${formatMoney(monthlyBill(row.later.rate, usage).usd)}.`;
}
