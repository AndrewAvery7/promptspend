import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Catalog } from '../pricing/catalog';
import type { PricingCatalog } from '../pricing/types';
import { exampleShareReceipt } from './example';

const raw = JSON.parse(readFileSync('public/data/pricing.json', 'utf8')) as PricingCatalog;
const asOf = new Date(raw.generatedAt);

describe('the example receipt the website and the app both show', () => {
  it('is worked out from the price list', () => {
    const priced = structuredClone(raw);
    for (const model of priced.models) {
      if (model.id === 'claude-opus-5-6') model.pricing = { input: 4, output: 20 };
      if (model.id === 'claude-haiku-5-5') model.pricing = { input: 0.4, output: 2 };
    }
    // 26,700 read and 5,400 written: $0.1068 + $0.108.
    expect(exampleShareReceipt(new Catalog(priced), asOf)).toMatchObject({
      estimatedTokens: '32,100, input and output',
      estimatedCost: '$0.215',
      priceDifference: '10× cheaper',
    });
  });

  it('is left out when either model has left the list', () => {
    for (const gone of ['claude-opus-5-6', 'claude-haiku-5-5']) {
      const models = raw.models.filter(({ id }) => id !== gone);
      expect(exampleShareReceipt(new Catalog({ ...raw, models }), asOf)).toBeNull();
    }
  });
});
