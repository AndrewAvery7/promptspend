import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Catalog } from '@/lib/pricing/catalog';
import { SCHEMA_VERSION, type Model, type PricingCatalog } from '@/lib/pricing/types';
import { DEFAULT_SCENARIO, MAX_MODELS } from '@/lib/url/scenario';
import { exampleModels } from '@/lib/select/example-models';
import { useEstimator } from '@/state/useEstimator';
import { STARTERS, StarterPicker, activeStarter } from './StarterPicker';

function model(id: string, overrides: Partial<Model> = {}): Model {
  return {
    id,
    providerId: 'acme',
    displayName: id,
    status: 'current',
    contextWindow: 200_000,
    pricing: { input: 1, output: 4 },
    tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    capabilityIndex: 50,
    provenance: { source: 'vendor', lastVerified: '2026-08-01' },
    ...overrides,
  } as Model;
}

const support = STARTERS.find((starter) => starter.id === 'support')!;

describe('STARTERS', () => {
  it('offers four or five examples with distinct ids and labels', () => {
    expect(STARTERS.length).toBeGreaterThanOrEqual(4);
    expect(STARTERS.length).toBeLessThanOrEqual(5);
    expect(new Set(STARTERS.map((s) => s.id)).size).toBe(STARTERS.length);
    expect(new Set(STARTERS.map((s) => s.label)).size).toBe(STARTERS.length);
  });

  // The sliders stop at 16,000 / 16,000 / 32,000 tokens, 30 turns and 50,000
  // conversations a day. A starter past those would put a thumb off the end of
  // its track and the label would disagree with the slider.
  it('keeps every value inside the range its slider can show', () => {
    for (const starter of STARTERS) {
      expect(starter.set.systemTokens).toBeGreaterThan(0);
      expect(starter.set.systemTokens).toBeLessThanOrEqual(16000);
      expect(starter.set.userTokens).toBeLessThanOrEqual(16000);
      expect(starter.set.outputTokens).toBeLessThanOrEqual(32000);
      expect(starter.set.turns).toBeGreaterThanOrEqual(1);
      expect(starter.set.turns).toBeLessThanOrEqual(30);
      expect(starter.set.conversationsPerDay).toBeGreaterThanOrEqual(10);
      expect(starter.set.conversationsPerDay).toBeLessThanOrEqual(50000);
      expect(starter.vendors.length).toBeLessThanOrEqual(MAX_MODELS);
    }
  });

  // Otherwise a first-time visitor's untouched page would show a chip pressed
  // that they never pressed.
  it('does not match the default scenario', () => {
    expect(activeStarter(DEFAULT_SCENARIO)).toBeUndefined();
  });
});

describe('the models each example starts with, in the published catalog', () => {
  const published = new Catalog(
    JSON.parse(readFileSync('public/data/pricing.json', 'utf8')) as PricingCatalog,
  );

  it.each(STARTERS.map((starter) => [starter.label, starter] as const))(
    '%s names only models worth starting on',
    (_, starter) => {
      const ids = exampleModels(published, starter.vendors, starter.tier);
      expect(ids.length).toBeGreaterThanOrEqual(2);
      for (const id of ids) {
        const picked = published.get(id)!;
        expect(picked.status, `${id} is retired`).toBe('current');
        // The fault this replaced: a model its own vendor has since beaten for
        // the same money or less.
        const better = published.selectableModels.filter(
          (other) =>
            other.providerId === picked.providerId &&
            other.status === 'current' &&
            !other.specialty &&
            !/eap|preview/.test(other.id) &&
            (other.capabilityIndex ?? 0) > picked.capabilityIndex! &&
            other.pricing.input <= picked.pricing.input &&
            other.pricing.output <= picked.pricing.output,
        );
        expect(
          better.map((other) => other.id),
          `${id} is beaten at its own price`,
        ).toEqual([]);
      }
    },
  );
});

describe('StarterPicker', () => {
  it('renders real buttons, presses the one the numbers match, and reports clicks', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    const scenario = {
      ...DEFAULT_SCENARIO,
      ...support.set,
    };
    render(<StarterPicker scenario={scenario} onPick={onPick} />);

    expect(screen.getByRole('group', { name: 'Start from an example:' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Support chatbot' })).toHaveAttribute('aria-pressed', 'true');
    for (const other of STARTERS.filter((s) => s !== support)) {
      expect(screen.getByRole('button', { name: other.label })).toHaveAttribute('aria-pressed', 'false');
    }
    expect(screen.getByText(/Illustrative starting points/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Coding assistant' }));
    expect(onPick).toHaveBeenCalledWith(STARTERS.find((s) => s.id === 'coding'));
  });

  it('lets go of the chip once any value it set is changed', () => {
    const scenario = {
      ...DEFAULT_SCENARIO,
      ...support.set,
      turns: support.set.turns + 1,
    };
    expect(activeStarter(scenario)).toBeUndefined();
    // Its caching, retries and days are part of the example too.
    expect(activeStarter({ ...DEFAULT_SCENARIO, ...support.set })).toBe(support);
    expect(activeStarter({ ...DEFAULT_SCENARIO, ...support.set, retryRate: 0.5 })).toBeUndefined();
    expect(activeStarter({ ...DEFAULT_SCENARIO, ...support.set, useBatchApi: true })).toBeUndefined();
  });
});

describe('useEstimator.applyStarter', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  const catalogWith = (models: Model[]) =>
    new Catalog({
      schemaVersion: SCHEMA_VERSION,
      generatedAt: '2026-08-01T06:00:00.000Z',
      providers: ['acme', ...support.vendors].map((id) => ({ id, name: id, country: 'US' })),
      models,
    } as PricingCatalog);

  it('fills the workload and swaps in the models its vendors sell now, skipping the rest', async () => {
    const [first, second, third] = support.vendors;
    const small = { input: 0.2, output: 1 };
    const catalog = catalogWith([
      model('other-a'),
      model('other-b'),
      model('first', { providerId: first, pricing: small }),
      model('first-older', { providerId: first, pricing: small, capabilityIndex: 40 }),
      // Better, but past what this example's tier spends.
      model('first-large', { providerId: first, pricing: { input: 5, output: 25 }, capabilityIndex: 90 }),
      // Shut down: kept as a record, never selected.
      model('second', { providerId: second, pricing: small, status: 'deprecated' }),
      model('third', { providerId: third, pricing: small }),
      model('third-eap', { providerId: third, pricing: small, capabilityIndex: 80 }),
    ]);
    const { result } = renderHook(() => useEstimator(catalog));

    act(() => result.current.applyStarter(support));

    const { scenario } = result.current;
    expect(scenario.systemTokens).toBe(support.set.systemTokens);
    expect(scenario.userTokens).toBe(support.set.userTokens);
    expect(scenario.outputTokens).toBe(support.set.outputTokens);
    expect(scenario.turns).toBe(support.set.turns);
    expect(scenario.conversationsPerDay).toBe(support.set.conversationsPerDay);
    expect(scenario).toMatchObject({ cacheReuse: 'both', retryRate: 0.02, daysPerMonth: 30 });
    // The fourth vendor has nothing in this catalog; the second's is shut down.
    expect(scenario.modelIds).toEqual(['first', 'third']);
    // The page's first write was a moment ago, so this one waits its turn.
    await waitFor(() => expect(window.location.search).toMatch(`sys=${support.set.systemTokens}`));
    expect(window.location.search).toMatch(`cpd=${support.set.conversationsPerDay}`);
  });

  it('keeps the current models when fewer than two suggestions are available', () => {
    const catalog = catalogWith([
      model('other-a'),
      model('other-b'),
      model('only', { providerId: support.vendors[0] }),
    ]);
    const { result } = renderHook(() => useEstimator(catalog));
    const before = result.current.scenario.modelIds;

    act(() => result.current.applyStarter(support));

    expect(result.current.scenario.modelIds).toEqual(before);
    expect(result.current.scenario.turns).toBe(support.set.turns);
  });

  it('puts back what the last example assumed, and keeps what only the visitor can know', () => {
    const catalog = catalogWith([model('other-a'), model('other-b')]);
    const { result } = renderHook(() => useEstimator(catalog));
    act(() => {
      result.current.updateNumber('revenuePerUserPerMonth', 40);
      result.current.updateNumber('reasoningMultiplier', 2);
      result.current.applyStarter(support);
    });
    act(() => result.current.applyStarter(STARTERS.find((s) => s.id === 'summarize')!));

    expect(result.current.scenario).toMatchObject({
      cacheReuse: 'none',
      daysPerMonth: 22,
      revenuePerUserPerMonth: 40,
      reasoningMultiplier: 2,
    });
  });

  // A field left in Paste mode would have its pasted count mirrored straight
  // back over the example's number, so the starter would appear to do nothing.
  it('puts pasted fields back on their sliders so the example takes effect', () => {
    const catalog = catalogWith([model('other-a'), model('other-b')]);
    const { result } = renderHook(() => useEstimator(catalog));

    act(() => {
      result.current.setFieldMode('system', 'paste');
      result.current.setFieldText('system', 'You are a helpful assistant.');
    });
    act(() => result.current.applyStarter(support));

    expect(result.current.fields.system.mode).toBe('slider');
    // The text is kept, so switching back to Paste does not lose it.
    expect(result.current.fields.system.text).toBe('You are a helpful assistant.');
    expect(result.current.scenario.systemTokens).toBe(support.set.systemTokens);
  });
});
