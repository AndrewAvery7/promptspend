import { describe, expect, it } from 'vitest';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import { fixtureVideoCatalog } from '../../src/lib/video/test-fixtures';
import { videoCatalogHash } from '../../src/lib/video/types';
import { validateVideoSection } from './video-catalog';

const text = {
  schemaVersion: 1,
  generatedAt: '2026-12-19T00:00:00.000Z',
  providers: [
    { id: 'google', name: 'Google', country: 'US' },
    { id: 'xai', name: 'xAI', country: 'US' },
  ],
  models: [{ id: 'gemini-3-pro' }],
} as unknown as PricingCatalog;

const images = {
  section: 'images',
  providers: [
    {
      id: 'bytedance',
      name: 'ByteDance',
      country: 'CN',
      pricingUrl: 'https://docs.byteplus.com/en/docs/modelark/model-pricing',
    },
  ],
  models: [{ id: 'bytedance-seedream-5-5', vendorModelId: 'dola-seedream-5-5-261028' }],
};

function rehash<T extends ReturnType<typeof fixtureVideoCatalog>>(cat: T): T {
  return { ...cat, catalogHash: videoCatalogHash(cat) };
}

describe('validateVideoSection', () => {
  it('passes a valid file and summarizes it', () => {
    const result = validateVideoSection(fixtureVideoCatalog(), text, images);
    expect(result.errors).toEqual([]);
    expect(result.summary).toMatch(
      /3 models, 3 providers, 0 flagged.*separate from the text and image catalogs/,
    );
  });

  it('returns schema errors without going further', () => {
    expect(validateVideoSection({}, text, images).errors.length).toBeGreaterThan(0);
  });

  it('names the expected fingerprint after a hand edit', () => {
    const cat = fixtureVideoCatalog();
    cat.models[0]!.prices[0]!.usdPerSecond = 0.09;
    expect(validateVideoSection(cat, text, images).errors.join()).toMatch(/hash to [0-9a-f]{16}/);
  });

  it('refuses an id that is also a text model or an image model', () => {
    const cat = fixtureVideoCatalog();
    cat.models[1]!.vendorModelId = 'gemini-3-pro';
    cat.models[2]!.vendorModelId = 'dola-seedream-5-5-261028';
    const errors = validateVideoSection(rehash(cat), text, images).errors.join('\n');
    expect(errors).toMatch(/"gemini-3-pro" is also a text-catalog model id/);
    expect(errors).toMatch(/"dola-seedream-5-5-261028" is also an images-catalog model id/);
  });

  it('keeps a provider the same lab in every section', () => {
    const cat = fixtureVideoCatalog();
    cat.providers[2]!.name = 'Bytedance Ltd';
    expect(validateVideoSection(rehash(cat), text, images).errors.join()).toMatch(
      /"Bytedance Ltd" \(CN\) for video but "ByteDance" \(CN\) for images/,
    );
  });
});
