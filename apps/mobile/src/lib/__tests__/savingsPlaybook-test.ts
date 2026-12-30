import {
  Catalog,
  compareModels,
  priceModel,
  type EngineOptions,
  type Model,
  type PricingCatalog,
  type Scale,
  type Workload,
} from '@promptspend/core';

import { buildSavingsPlaybook } from '@/lib/savingsPlaybook';

const scale: Scale = {
  conversationsPerDay: 1000,
  monthlyActiveUsers: 500,
  revenuePerUserPerMonth: 20,
};
const workload: Workload = { outputTokens: 1000, systemTokens: 1000, turns: 4, userTokens: 500 };

function model(id: string, input: number, output: number, extras: Partial<Model['pricing']> = {}): Model {
  return {
    capabilities: { reasoning: false, vision: false },
    contextWindow: 128000,
    displayName: id,
    id,
    pricing: { input, output, ...extras },
    provenance: { lastVerified: '2026-08-12', source: 'vendor' },
    providerId: 'test',
    status: 'current',
    tokenizer: { charsPerToken: 4, cjkCharsPerToken: 1.5, kind: 'approx' },
  };
}

/** The first model is the one in use, and all of them are on sale; `compared` lists the ones picked. */
function ideas(
  models: Model[],
  {
    compared = models,
    options = {},
    size = scale,
  }: { compared?: Model[]; options?: Partial<EngineOptions>; size?: Scale } = {},
) {
  const priceOf = (item: Model) => priceModel(item, workload, size, options);
  return buildSavingsPlaybook({
    catalog: new Catalog({
      generatedAt: '2026-08-12T00:00:00Z',
      models,
      providers: ['test', 'other'].map((id) => ({ country: 'US', id, name: `${id} company` })),
      schemaVersion: 2,
    } as PricingCatalog),
    compared: compareModels(compared, workload, size, options),
    current: priceOf(models[0]!),
    options,
    priceOf,
    scale: size,
    workload,
  });
}
const from = (providerId: string, item: Model, more: Partial<Model> = {}): Model => ({
  ...item,
  providerId,
  ...more,
});

describe('Savings Playbook', () => {
  test('ranks a cheaper model from the same company even when it is not being compared', () => {
    const current = model('Current', 5, 20);
    const sibling = model('Small sibling', 0.5, 2);
    const rival = from('other', model('Rival', 1, 4));
    const levers = ideas([current, sibling, rival], { compared: [current, rival] });

    expect(levers.map((lever) => lever.title).slice(0, 2)).toEqual([
      'Switch to Small sibling',
      'Switch to Rival',
    ]);
    expect(levers[0]!.detail).toMatch(/^Also from test company\. The same work costs \$[\d,.]+ a month\.$/);
    expect(levers[1]!.detail).toContain('Cheapest of the 2 models you compared.');
  });

  test('names a model once, and never one that warns it cannot hold the conversation', () => {
    const current = model('Current', 5, 20);
    const both = model('Both', 0.5, 2);
    const tiny = { ...model('Tiny window', 0.1, 0.2), contextWindow: 1000 };
    const models = ideas([current, both, tiny]).filter((lever) => lever.kind === 'model');

    expect(models.map((lever) => lever.title)).toEqual(['Switch to Both']);
  });

  test('says the gap between the two bills as they are printed', () => {
    const current = model('Current', 5, 20);
    const other = model('Other', 0.51, 2.03);
    const bill = (item: Model) => priceModel(item, workload, scale, {}).scaled.perMonth;
    const [lever] = ideas([current, other]);

    expect(lever!.monthlySavings).toBe(Math.round(bill(current)) - Math.round(bill(other)));
  });

  test('does not suggest a model that is cheaper only until its promotion ends', () => {
    const asOf = new Date('2026-12-29T12:00:00Z');
    const current = model('Steady', 1.5, 7);
    const promoted = model('Promoted', 2, 10, { intro: { input: 1, output: 5, until: '2026-12-31' } });
    const suggest = (day: Date) =>
      ideas([current, promoted], { options: { asOf: day } }).filter((lever) => lever.kind === 'model');

    expect(compareModels([current, promoted], workload, scale, { asOf })[0]?.model.id).toBe('Promoted');
    expect(suggest(asOf)).toEqual([]);
  });

  test('ranks deterministic, positive savings and explains model non-equivalence', () => {
    const current = model('Current model', 5, 20, {
      batchDiscount: 0.5,
      cachedInput: 1,
      cacheWrite: 6.25,
    });
    const alternative = model('Lower-cost model', 1, 2);
    const levers = ideas([current, alternative]);

    expect(levers.length).toBeGreaterThanOrEqual(4);
    expect(levers.every((lever) => lever.monthlySavings > 0 && lever.annualSavings > 0)).toBe(true);
    expect(levers).toEqual([...levers].sort((a, b) => b.monthlySavings - a.monthlySavings));
    expect(levers.find((lever) => lever.kind === 'model')?.caution).toBe(
      'Cheaper models can be weaker. Try your own prompts before switching.',
    );
    // Advice for somebody who has never met these words.
    for (const { caution, detail, title } of levers) {
      expect(`${title} ${detail} ${caution}`).not.toMatch(
        /workload|asynchron|provider|prototype|latency|prefix|cache-hit|eligible|representative|history-bearing/i,
      );
    }
    expect(levers.map((lever) => lever.kind)).toEqual(
      expect.arrayContaining(['batch', 'cache', 'model', 'output', 'turns']),
    );
  });

  test('does not offer caching or batch when the model publishes no applicable rate', () => {
    const current = model('Plain model', 2, 8);
    const levers = ideas([current]);

    expect(levers.some((lever) => lever.kind === 'cache')).toBe(false);
    expect(levers.some((lever) => lever.kind === 'batch')).toBe(false);
  });

  test('returns no flattering recommendation for a zero-volume scenario', () => {
    const current = model('Current model', 5, 20, { batchDiscount: 0.5, cachedInput: 1 });
    const zeroScale = { ...scale, conversationsPerDay: 0 };

    expect(ideas([current], { size: zeroScale })).toEqual([]);
  });
});
