import {
  Catalog,
  compareModels,
  computeCost,
  scaleCost,
  type Model,
  type PricingCatalog,
} from '@promptspend/core';

import { waysToPayLess } from '../WaysToPay';
import { DEFAULT_WORKLOAD } from '@/state/useLaunchState';

const day = new Date('2026-08-31T12:00:00Z');
const model = (id: string, providerId: string, output: number, more: Partial<Model> = {}) => ({
  id,
  providerId,
  displayName: id,
  status: 'current',
  contextWindow: 200_000,
  pricing: { input: output / 5, output },
  tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
  capabilities: { reasoning: false, vision: false },
  provenance: { source: 'vendor', lastVerified: '2026-08-31' },
  ...more,
});
const catalog = new Catalog({
  schemaVersion: 2,
  generatedAt: day.toISOString(),
  providers: [
    { id: 'one', name: 'One', country: 'US' },
    { id: 'two', name: 'Two', country: 'US' },
  ],
  models: [
    model('big', 'one', 20),
    model('small', 'one', 5),
    model('tiny window', 'one', 1, { contextWindow: 1000 }),
    model('rival', 'two', 2),
    model('dear', 'two', 50),
  ],
} as PricingCatalog);
// The second argument is a day, as in the app: a caller that passes a list position by mistake fails here.
const priceOf = (item: Model, on: Date = day) => {
  const breakdown = computeCost(item, DEFAULT_WORKLOAD, { asOf: new Date(on.getTime()) });
  return { breakdown, model: item, scaled: scaleCost(breakdown.total, DEFAULT_WORKLOAD) };
};
const compared = (...ids: string[]) =>
  compareModels(
    ids.map((id) => catalog.get(id)!),
    DEFAULT_WORKLOAD,
    DEFAULT_WORKLOAD,
  );
const titles = (id: string, ...others: string[]) => {
  const chosen = catalog.get(id)!;
  return waysToPayLess(catalog, chosen, priceOf(chosen), priceOf, compared(id, ...others)).map(
    (way) => way.title,
  );
};

test('offers the cheaper model from the same company, then the cheapest one compared', () => {
  expect(titles('big', 'rival', 'dear')).toEqual(['Stay with One: small', 'Cheapest you compared: rival']);
});

test('offers nothing that costs more, and names one model once', () => {
  expect(titles('rival', 'dear')).toEqual([]);
  expect(titles('big', 'small')).toEqual(['Stay with One: small']);
});

test('leaves out a model whose window is too small for the conversation', () => {
  expect(titles('big').join()).not.toContain('tiny window');
});
