import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertSpeechAndReranking,
  billsFor,
  DEFAULT_USAGE,
  monthlyBill,
  rateOn,
  ratePrice,
  type SpeechAndReranking,
  type Usage,
} from './unit-prices';

const file = (): SpeechAndReranking => {
  const value: unknown = JSON.parse(
    readFileSync(resolve(__dirname, '../../data/speech-and-reranking.json'), 'utf8'),
  );
  assertSpeechAndReranking(value);
  return value;
};
const month = (over: Partial<Usage>): Usage => ({ ...DEFAULT_USAGE, ...over });

/** Each expected figure was worked out by hand, not copied from the code. */
describe('a month at a price', () => {
  it('bills audio by the minute and by the hour on one scale', () => {
    expect(monthlyBill({ per: 'minute', usd: 0.0045 }, month({ minutes: 10_000 })).usd).toBeCloseTo(45, 9);
    const hour = monthlyBill({ per: 'hour', usd: 0.24 }, month({ minutes: 90 }));
    expect(hour.usd).toBeCloseTo(0.36, 9);
    expect(hour.working).toBe('90 minutes ÷ 60 × $0.24');
  });

  it('bills text by the thousand and the million characters', () => {
    expect(monthlyBill({ per: '1K characters', usd: 0.03 }, month({ characters: 250_000 })).usd).toBeCloseTo(
      7.5,
      9,
    );
    expect(monthlyBill({ per: '1M characters', usd: 15 }, month({ characters: 250_000 })).usd).toBeCloseTo(
      3.75,
      9,
    );
  });

  it('turns characters into speech for a voice billed by audio tokens', () => {
    // 850,000 characters / 850 = 1,000 minutes = 60,000 s = 1.5M audio tokens x $9 = $13.50.
    // 850,000 / 4 = 212,500 text tokens x $0.50 per 1M = $0.10625.
    const bill = monthlyBill(
      { per: 'audio tokens', textIn: 0.5, audioOut: 9, tokensPerSecond: 25 },
      month({ characters: 850_000 }),
    );
    expect(bill.usd).toBeCloseTo(13.60625, 9);
    expect(bill.working).toContain('1,000 minutes of speech');
    expect(
      monthlyBill(
        { per: 'audio tokens', textIn: 1, audioOut: 1, tokensPerSecond: 25 },
        month({ charactersPerMinute: 0 }),
      ).usd,
    ).toBeGreaterThan(1);
  });

  it('never makes a voice look free while its pace is empty or half typed', () => {
    const rate = { per: 'audio tokens', textIn: 0.5, audioOut: 6, tokensPerSecond: 25 } as const;
    const bill = (charactersPerMinute: number): ReturnType<typeof monthlyBill> =>
      monthlyBill(rate, month({ charactersPerMinute }));
    expect(bill(0)).toEqual(bill(850));
    expect(bill(0).working).toContain('÷ 850 =');
    expect(bill(1e12)).toEqual(bill(1_500));
    expect(bill(8)).toEqual(bill(200));
  });

  it('charges the later minutes less where the vendor does', () => {
    // 500,000 x $0.016 + 500,000 x $0.01 + 200,000 x $0.008 = 8,000 + 5,000 + 1,600.
    const rate = {
      per: 'minute',
      usd: 0.016,
      tiers: [
        { above: 500_000, usd: 0.01 },
        { above: 1_000_000, usd: 0.008 },
      ],
    } as const;
    const bill = monthlyBill(rate, month({ minutes: 1_200_000 }));
    expect(bill.usd).toBeCloseTo(14_600, 6);
    expect(bill.working).toBe(
      '500,000 minutes × $0.016 + 500,000 minutes × $0.01 + 200,000 minutes × $0.008',
    );
    expect(monthlyBill(rate, month({ minutes: 10_000 })).working).toBe('10,000 minutes × $0.016');
    expect(monthlyBill(rate, month({ minutes: 0 })).usd).toBe(0);
  });

  it('counts no more of a document than the vendor reads', () => {
    // 5,000 tokens cut at 1,024, plus 20, is three pieces: 50 documents are 150, two units.
    const rate = {
      per: '1K searches',
      usd: 2,
      documents: 100,
      chunkTokens: 500,
      cutAtTokens: 1_024,
    } as const;
    expect(monthlyBill(rate, month({ documentTokens: 5_000 })).usd).toBeCloseTo(400, 9);
  });

  it('counts the question once for every document at a token price', () => {
    // 1,000 x 50 x (300 + 20) = 16M tokens x $0.05 = $0.80.
    expect(monthlyBill({ per: '1M tokens', usd: 0.05 }, month({ searches: 1_000 })).usd).toBeCloseTo(0.8, 9);
  });

  it('charges a search again past 100 documents, or when long ones are split', () => {
    const rate = { per: '1K searches', usd: 2, documents: 100, chunkTokens: 500 } as const;
    expect(monthlyBill(rate, month({ searches: 1_000, documents: 100 })).usd).toBeCloseTo(2, 9);
    expect(monthlyBill(rate, month({ searches: 1_000, documents: 101 })).usd).toBeCloseTo(4, 9);
    // 1,020 tokens is three pieces of 500, so 100 documents are 300 pieces: three units.
    const long = monthlyBill(rate, month({ searches: 1_000, documents: 100, documentTokens: 1_000 }));
    expect(long.usd).toBeCloseTo(6, 9);
    expect(long.working).toContain('3 units (100 documents, each counted as 3, 100 to a unit)');
    expect(
      monthlyBill(
        { per: '1K searches', usd: 2, documents: 100 },
        month({ searches: 1_000, documentTokens: 9_000 }),
      ).usd,
    ).toBeCloseTo(2, 9);
  });
});

describe('prices that change on a day', () => {
  const row = {
    rate: { per: 'minute', usd: 1 },
    later: { from: '2027-01-01', rate: { per: 'minute', usd: 2 } },
    ends: '2027-02-01',
  } as const;

  it('switches on the day and stops at the shutdown', () => {
    expect(rateOn(row, '2026-12-31')).toEqual(row.rate);
    expect(rateOn(row, '2027-01-01')).toEqual(row.later.rate);
    expect(rateOn(row, '2027-02-01')).toBeNull();
    expect(billsFor([row], DEFAULT_USAGE, '2027-02-01')).toEqual([]);
  });

  it('puts the cheapest first', () => {
    const cheap = { rate: { per: 'hour', usd: 1 } } as const;
    expect(billsFor([row, cheap], DEFAULT_USAGE, '2026-12-31').map((bill) => bill.row)).toEqual([cheap, row]);
  });
});

describe('the price file', () => {
  it('is refused when the two readings differ, or there was only one', () => {
    const differs = file();
    (differs.recorded[0]!.secondReading.rate as { usd: number }).usd += 0.0001;
    expect(() => assertSpeechAndReranking(differs)).toThrow('the two readings differ');
    const later = file();
    delete later.textToSpeech.find((row) => row.later)!.secondReading.later;
    expect(() => assertSpeechAndReranking(later)).toThrow('the two readings differ');
    const once = file();
    delete (once.live[0] as Partial<(typeof once.live)[0]>).secondReading;
    expect(() => assertSpeechAndReranking(once)).toThrow('was read only once');
  });

  it('is refused with a unit from another list, a repeated id or no source', () => {
    const mixed = file();
    mixed.recorded[0]!.rate = { per: '1M characters', usd: 1 };
    expect(() => assertSpeechAndReranking(mixed)).toThrow('no usable price');
    const twice = file();
    twice.live[0]!.id = twice.recorded[0]!.id;
    expect(() => assertSpeechAndReranking(twice)).toThrow('an id of its own');
    const unsourced = file();
    unsourced.reranking[0]!.url = '';
    expect(() => assertSpeechAndReranking(unsourced)).toThrow('an https address');
  });

  it('writes each price as the vendor does', () => {
    const rows = file();
    const price = (id: string): string =>
      ratePrice(
        [...rows.recorded, ...rows.textToSpeech, ...rows.reranking].find((row) => row.id === id)!.rate,
      );
    expect(price('openai-transcribe')).toBe('$0.0045 per minute');
    expect(price('deepgram-aura2')).toBe('$0.03 per 1,000 characters');
    expect(price('aws-cohere-rerank')).toBe('$2 per 1,000 searches');
  });
});
