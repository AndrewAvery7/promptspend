import { describe, expect, it } from 'vitest';
import { buildOutboundChanges } from './notify';
import { SCHEMA_VERSION, type Model, type PricingCatalog } from '../../src/lib/pricing/types';

function model(overrides: Partial<Model> & { id: string }): Model {
  return {
    providerId: 'openai',
    displayName: overrides.id,
    status: 'current',
    contextWindow: 400_000,
    pricing: { input: 5, output: 30 },
    tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
    capabilities: { reasoning: true, vision: true },
    provenance: { source: 'vendor', lastVerified: '2026-08-01' },
    ...overrides,
  };
}

function catalog(models: Model[]): PricingCatalog {
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-08-02T06:00:00.000Z',
    providers: [
      { id: 'openai', name: 'OpenAI', country: 'US' },
      { id: 'anthropic', name: 'Anthropic', country: 'US' },
    ],
    models,
  };
}

describe('what reaches a subscriber', () => {
  it('reports a headline rate change once per model, not once per field', () => {
    const before = catalog([model({ id: 'gpt-5.6-sol', pricing: { input: 5, output: 30 } })]);
    const after = catalog([model({ id: 'gpt-5.6-sol', pricing: { input: 4, output: 24 } })]);

    expect(buildOutboundChanges(before, after)).toEqual([
      {
        modelId: 'gpt-5.6-sol',
        displayName: 'gpt-5.6-sol',
        provider: 'OpenAI',
        kind: 'price',
        before: { input: 5, output: 30 },
        after: { input: 4, output: 24 },
      },
    ]);
  });

  it('reports an addition with the rates it arrived at', () => {
    const after = catalog([
      model({ id: 'claude-opus-5', providerId: 'anthropic', pricing: { input: 9, output: 45 } }),
    ]);
    const changes = buildOutboundChanges(catalog([]), after);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      kind: 'added',
      provider: 'Anthropic',
      after: { input: 9, output: 45 },
    });
  });

  it('reports a removal, naming the provider from the catalog that still had it', () => {
    const before = catalog([model({ id: 'gpt-4-legacy' })]);
    const changes = buildOutboundChanges(before, catalog([model({ id: 'gpt-5.6-sol' })]));
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ modelId: 'gpt-4-legacy', kind: 'removed', provider: 'OpenAI' }),
      ]),
    );
  });
});

describe('what is deliberately withheld', () => {
  /**
   * The point of the filter. A run that refines a tokenizer ratio or rewords a
   * review note is a real catalog change and belongs in the changelog; waking
   * somebody's phone for it is how a useful alert becomes one people turn off.
   */
  it('stays silent on metadata that costs nobody anything', () => {
    const before = catalog([
      model({ id: 'gpt-5.6-sol', displayName: 'GPT-5.6 Sol', contextWindow: 400_000 }),
    ]);
    const after = catalog([
      model({
        id: 'gpt-5.6-sol',
        displayName: 'GPT-5.6 Sol',
        contextWindow: 500_000,
        tokenizer: { kind: 'approx', charsPerToken: 3.9, cjkCharsPerToken: 1.6 },
        provenance: { source: 'vendor', lastVerified: '2026-08-02', reviewNote: 'reworded' },
      }),
    ]);
    expect(buildOutboundChanges(before, after)).toEqual([]);
  });

  it('stays silent when only a secondary rate moves', () => {
    const before = catalog([
      model({ id: 'gpt-5.6-sol', pricing: { input: 5, output: 30, cacheWrite: 6.25 } }),
    ]);
    const after = catalog([model({ id: 'gpt-5.6-sol', pricing: { input: 5, output: 30, cacheWrite: 7.0 } })]);
    expect(buildOutboundChanges(before, after)).toEqual([]);
  });

  /**
   * `gpt-5.6` routes to `gpt-5.6-sol`. Both rows move together on every price
   * change, so counting the alias would tell everyone the same news twice.
   */
  it('does not announce a routing alias as a separate model', () => {
    const before = catalog([
      model({ id: 'gpt-5.6-sol', pricing: { input: 5, output: 30 } }),
      model({ id: 'gpt-5.6', aliasOf: 'gpt-5.6-sol', pricing: { input: 5, output: 30 } }),
    ]);
    const after = catalog([
      model({ id: 'gpt-5.6-sol', pricing: { input: 4, output: 24 } }),
      model({ id: 'gpt-5.6', aliasOf: 'gpt-5.6-sol', pricing: { input: 4, output: 24 } }),
    ]);

    const changes = buildOutboundChanges(before, after);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.modelId).toBe('gpt-5.6-sol');
  });

  it('is empty when nothing at all changed', () => {
    const same = catalog([model({ id: 'gpt-5.6-sol' })]);
    expect(buildOutboundChanges(same, same)).toEqual([]);
  });
});

describe('promotions', () => {
  const promoted = (until: string, input = 0.75, output = 3.75) =>
    model({ id: 'gemini', pricing: { input: 1.5, output: 7.5, intro: { input, output, until } } });
  const standard = model({ id: 'gemini', pricing: { input: 1.5, output: 7.5 } });
  const between = (before: string, after: string) => ({ before: new Date(before), after: new Date(after) });
  const oneMorning = between('2026-12-30T07:22:00Z', '2026-12-31T07:22:00Z');
  const overnight = between('2026-12-31T07:22:00Z', '2027-01-01T07:22:00Z');

  /** The case that started this: the file does not change, and the bill doubles. */
  it('announces a promotion that ran out overnight, with an unchanged catalog', () => {
    const same = catalog([promoted('2026-12-31')]);
    expect(buildOutboundChanges(same, same, overnight)).toEqual([
      {
        modelId: 'gemini',
        displayName: 'gemini',
        provider: 'OpenAI',
        kind: 'price',
        before: { input: 0.75, output: 3.75 },
        after: { input: 1.5, output: 7.5 },
        promotion: { event: 'ended', until: '2026-12-31' },
      },
    ]);
  });

  it('says nothing while the promotion still has hours to run', () => {
    const same = catalog([promoted('2026-12-31')]);
    const lastDay = between('2026-12-31T07:22:00Z', '2026-12-31T23:59:00Z');
    expect(buildOutboundChanges(same, same, lastDay)).toEqual([]);
  });

  it('announces the end once, whether or not the sync has removed the expired row', () => {
    const next = between('2027-01-01T07:22:00Z', '2027-01-02T07:22:00Z');
    expect(buildOutboundChanges(catalog([promoted('2026-12-31')]), catalog([standard]), next)).toEqual([]);
    expect(
      buildOutboundChanges(catalog([promoted('2026-12-31')]), catalog([standard]), overnight),
    ).toMatchObject([{ kind: 'price', promotion: { event: 'ended', until: '2026-12-31' } }]);
  });

  it('does not date an early withdrawal with a day that has not come', () => {
    const changes = buildOutboundChanges(catalog([promoted('2027-05-16')]), catalog([standard]), oneMorning);
    expect(changes[0]?.promotion).toEqual({ event: 'ended' });
  });

  it('announces a promotion starting, with its end and the standard price', () => {
    const changes = buildOutboundChanges(catalog([standard]), catalog([promoted('2027-01-31')]), oneMorning);
    expect(changes).toMatchObject([
      {
        kind: 'price',
        before: { input: 1.5, output: 7.5 },
        after: { input: 0.75, output: 3.75 },
        promotion: { event: 'started', until: '2027-01-31', standard: { input: 1.5, output: 7.5 } },
      },
    ]);
  });

  it('announces an extension, though the price has not moved', () => {
    const changes = buildOutboundChanges(
      catalog([promoted('2026-12-31')]),
      catalog([promoted('2027-01-31')]),
      oneMorning,
    );
    expect(changes).toMatchObject([
      {
        kind: 'promotion',
        after: { input: 0.75, output: 3.75 },
        promotion: { event: 'extended', until: '2027-01-31' },
      },
    ]);
  });

  it('announces a promotional price that itself moved', () => {
    const changes = buildOutboundChanges(
      catalog([promoted('2026-12-31')]),
      catalog([promoted('2026-12-31', 0.5, 2.5)]),
      oneMorning,
    );
    expect(changes).toMatchObject([
      { kind: 'price', after: { input: 0.5, output: 2.5 }, promotion: { event: 'changed' } },
    ]);
  });

  it('keeps to what the owner chose: no notice before the end, none for a nearer date', () => {
    const same = catalog([promoted('2027-01-02')]);
    expect(buildOutboundChanges(same, same, oneMorning)).toEqual([]);
    expect(
      buildOutboundChanges(catalog([promoted('2027-01-31')]), catalog([promoted('2027-01-05')]), oneMorning),
    ).toEqual([]);
  });

  it('says nothing about a standard price that nobody is paying yet', () => {
    const changes = buildOutboundChanges(
      catalog([promoted('2026-12-31')]),
      catalog([
        model({
          id: 'gemini',
          pricing: { input: 2, output: 9, intro: { input: 0.75, output: 3.75, until: '2026-12-31' } },
        }),
      ]),
      oneMorning,
    );
    expect(changes).toEqual([]);
  });

  it('stays silent when a withdrawn model’s promotion lapses', () => {
    const gone = catalog([{ ...promoted('2026-12-31'), status: 'deprecated' }]);
    expect(buildOutboundChanges(gone, gone, overnight)).toEqual([]);
  });
});
