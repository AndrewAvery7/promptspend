import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { exampleReceipt } from './exampleReceipt';

const raw = JSON.parse(readFileSync('public/data/pricing.json', 'utf8')) as PricingCatalog;
const asOf = new Date(raw.generatedAt);

describe('the example receipt', () => {
  it('can be drawn from the price list as it stands', () => {
    // Fails the day either model leaves the list, so the page is given a new example.
    expect(exampleReceipt(new Catalog(raw), asOf)).not.toBeNull();
  });

  it('prices a six-turn support chat at the rates in the list', () => {
    const priced = structuredClone(raw);
    for (const model of priced.models) {
      if (model.id === 'claude-opus-5-6') model.pricing = { ...model.pricing, input: 4, output: 20 };
    }
    const example = exampleReceipt(new Catalog(priced), asOf)!;
    // By hand: 6 x 800 instructions + 21 x 400 questions + 15 x 900 earlier answers = 26,700 read.
    expect(example.inputWork).toBe('26,700 tokens × $4.00 per 1M');
    expect(example.input).toBe('$0.107');
    expect(example.outputWork).toBe('5,400 tokens × $20.00 per 1M');
    expect(example.output).toBe('$0.108');
    expect(example.total).toBe('$0.215');
    expect(example.share.estimatedCost).toBe(example.total);
  });

  it('is left out when its model is not in the list', () => {
    const without = { ...raw, models: raw.models.filter((model) => model.id !== 'claude-opus-5-6') };
    expect(exampleReceipt(new Catalog(without), asOf)).toBeNull();
  });
});
