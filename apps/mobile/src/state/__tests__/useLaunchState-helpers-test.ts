import { Catalog, type PricingCatalog } from '@promptspend/core';

import type { MobileCatalogResult } from '@/data/catalog';
import { modelNoticeText } from '@/components/ModelNoticeCard';
import {
  describeModelChange,
  isCatalogResultUsable,
  reconcileComparisonSelection,
  resolveSelectedModelId,
} from '@/state/useLaunchState';

const pricing: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: '2026-08-16T12:00:00.000Z',
  providers: [{ id: 'test', name: 'Test', country: 'US' }],
  models: ['claude-sonnet-5', 'model-b', 'model-c', 'model-d', 'model-e'].map((id, index) => ({
    id,
    providerId: 'test',
    displayName: id,
    status: 'current' as const,
    contextWindow: 128_000,
    pricing: { input: 1 + index, output: 2 + index },
    tokenizer: { kind: 'approx' as const, charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor' as const, lastVerified: '2026-08-16' },
  })),
};

const catalog = new Catalog(pricing);

describe('a chosen model that is no longer sold', () => {
  const retired = new Catalog({
    ...pricing,
    models: pricing.models.map((model) =>
      model.id === 'model-b' ? { ...model, displayName: 'Model B', status: 'deprecated' as const } : model,
    ),
  });

  test('is named together with its stand-in, and with the saved copy', () => {
    const notice = describeModelChange(retired, 'model-b', ['model-c'], 'saved');
    expect(notice).toEqual({ from: 'Model B', to: 'claude-sonnet-5', origin: 'saved', dropped: [] });
    expect(modelNoticeText(notice!)).toBe(
      'Model B is no longer available, so this estimate now uses claude-sonnet-5. Your saved copy still names Model B.',
    );
  });

  test('is named when it leaves a comparison', () => {
    const notice = describeModelChange(retired, 'model-c', ['model-c', 'model-b', 'gone'], 'draft');
    expect(modelNoticeText(notice!)).toBe(
      'Model B and gone are no longer available, so they were left out of the comparison.',
    );
  });

  test('says nothing when every model is still sold, or nobody chose one', () => {
    expect(describeModelChange(retired, 'model-c', ['model-c', 'model-d'], 'saved')).toBeNull();
    expect(describeModelChange(retired, 'model-b', ['model-b'], null)).toBeNull();
    expect(describeModelChange(null, 'model-b', ['model-b'], 'saved')).toBeNull();
  });
});

describe('launch catalog reconciliation', () => {
  test('keeps valid unique comparison ids and enforces the four-model ceiling', () => {
    expect(
      reconcileComparisonSelection(catalog, ['model-b', 'model-b', 'model-c', 'model-d', 'model-e']),
    ).toEqual(['model-b', 'model-c', 'model-d', 'model-e']);
  });

  test('uses one consistent fallback when a restored model no longer exists', () => {
    expect(resolveSelectedModelId(catalog, 'removed-model')).toBe('claude-sonnet-5');
  });

  test('treats a catalog as usable only inside the 24-hour window', () => {
    const result: MobileCatalogResult = {
      catalog,
      refreshedAt: new Date('2026-08-15T12:00:00.001Z'),
      source: 'cache',
      warning: null,
    };

    expect(isCatalogResultUsable(result, new Date('2026-08-16T12:00:00.000Z'))).toBe(true);
    expect(
      isCatalogResultUsable(
        { ...result, refreshedAt: new Date('2026-08-15T12:00:00.000Z') },
        new Date('2026-08-16T12:00:00.000Z'),
      ),
    ).toBe(false);
  });
});
