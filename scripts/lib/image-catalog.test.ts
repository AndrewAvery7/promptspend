import { describe, expect, it } from 'vitest';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import { fixtureImageCatalog } from '../../src/lib/images/test-fixtures';
import { validateImageSection } from './image-catalog';

const text = {
  schemaVersion: 1,
  generatedAt: '2026-12-19T00:00:00.000Z',
  providers: [
    { id: 'google', name: 'Google', country: 'US' },
    { id: 'xai', name: 'xAI', country: 'US' },
  ],
  models: [{ id: 'gemini-3-pro' }],
} as unknown as PricingCatalog;

describe('validateImageSection', () => {
  it('passes a valid file and summarizes it', () => {
    const result = validateImageSection(fixtureImageCatalog(), text);
    expect(result.errors).toEqual([]);
    expect(result.summary).toMatch(/2 models, 2 providers, 0 flagged.*separate from the text catalog/);
  });

  it('returns schema errors without going further', () => {
    expect(validateImageSection({}, text).errors.length).toBeGreaterThan(0);
  });

  it('names the expected fingerprint after a hand edit', () => {
    const cat = fixtureImageCatalog();
    cat.models[0]!.prices[0]!.usd = 0.045;
    expect(validateImageSection(cat, text).errors.join()).toMatch(/hash to [0-9a-f]{16}/);
  });

  it('refuses an id that is also a text model', () => {
    const cat = fixtureImageCatalog();
    cat.models[1]!.vendorModelId = 'gemini-3-pro';
    const fixed = {
      ...cat,
      catalogHash: validateImageSection(cat, text)
        .errors.join()
        .match(/hash to ([0-9a-f]{16})/)![1]!,
    };
    expect(validateImageSection(fixed, text).errors.join()).toMatch(/also a text-catalog model id/);
  });

  it('keeps a provider the same lab in both sections', () => {
    const renamed = {
      ...text,
      providers: [{ id: 'google', name: 'Alphabet', country: 'US' }],
    } as PricingCatalog;
    expect(validateImageSection(fixtureImageCatalog(), renamed).errors.join()).toMatch(
      /"Google" \(US\) for images but "Alphabet" \(US\) for text/,
    );
  });
});
