import { describe, expect, it } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import type { Model } from '@/lib/pricing/types';
import { modelsFromLink } from './link-models';

const model = (id: string, displayName: string, extra: Partial<Model> = {}): Model => ({
  id,
  providerId: 'openai',
  displayName,
  status: 'current',
  contextWindow: 200_000,
  pricing: { input: 1, output: 2 },
  tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
  capabilities: { reasoning: false, vision: false },
  provenance: { source: 'vendor', lastVerified: '2026-12-01' },
  ...extra,
});

const catalog = new Catalog({
  schemaVersion: 2,
  generatedAt: '2026-12-01T00:00:00Z',
  providers: [{ id: 'openai', name: 'OpenAI', country: 'US' }],
  models: [
    model('sol', 'GPT Sol'),
    model('gpt', 'GPT', { aliasOf: 'sol' }),
    model('old', 'GPT Old', { status: 'deprecated' }),
    model('older', 'GPT Older', { status: 'deprecated' }),
  ],
});

describe('modelsFromLink', () => {
  it('keeps a link that needs nothing changed, and says nothing', () => {
    expect(modelsFromLink(catalog, ['sol'])).toEqual({ modelIds: ['sol'], removed: [] });
    expect(modelsFromLink(catalog, [])).toEqual({ modelIds: [], removed: [] });
  });

  it('follows a second name to the real model, once', () => {
    expect(modelsFromLink(catalog, ['gpt', 'sol'])).toEqual({ modelIds: ['sol'], removed: [] });
  });

  it('names what it removed, and why', () => {
    expect(modelsFromLink(catalog, ['sol', 'old']).removed).toEqual([
      'This link included GPT Old, which has been retired. It was removed.',
    ]);
    expect(modelsFromLink(catalog, ['sol', 'old', 'older', 'nope-1']).removed).toEqual([
      'This link included GPT Old and GPT Older, which have been retired. They were removed.',
      'This link included nope-1, which is not in our price list. It was removed.',
    ]);
  });

  it('says when the starting models have taken the link’s place', () => {
    const { modelIds, removed } = modelsFromLink(catalog, ['old']);
    expect(modelIds).toEqual([]);
    expect(removed.at(-1)).toMatch(/usual starting models/);
  });
});
