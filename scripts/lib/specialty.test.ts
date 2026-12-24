import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateCatalog, type Model, type PricingCatalog } from '../../src/lib/pricing/types';
import {
  SPECIALTIES,
  inferSpecialty,
  specialtyInfo,
  specialtyNote,
  validateSpecialties,
} from '../../src/lib/pricing/specialty';
import { loadCaptureRules } from './capture-rules';
import { fromLiteLLM, matchFamily, type Allowlist, type Override } from './normalize';
import { mergeCatalog } from './merge';

const ROOT = resolve(__dirname, '../..');

/** OpenAI's Specialized models: the sync labels them, gives them limits from
 *  the right place, flags what a person should look at, and the pipeline's
 *  strict check refuses a catalog that gets any of it wrong. */

const allowlist: Allowlist = {
  providers: [{ id: 'openai', name: 'OpenAI', country: 'US' }],
  globalExclude: [],
  families: [
    {
      id: 'openai',
      providerId: 'openai',
      include: ['^gpt-'],
      tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
      capabilities: { reasoning: true, vision: true },
    },
  ],
};

const row = (input: number, output: number, extra: Record<string, unknown> = {}) => ({
  mode: 'chat',
  input_cost_per_token: input / 1e6,
  output_cost_per_token: output / 1e6,
  ...extra,
});

const twinOverride: Override = {
  id: 'gpt-9-luna',
  providerId: 'openai',
  displayName: 'GPT-9 Luna',
  contextWindow: 1_050_000,
  maxInput: 922_000,
  maxOutput: 128_000,
  limitsSource: 'https://developers.openai.com/api/docs/models/gpt-9-luna',
};

function published(models: Model[]): PricingCatalog {
  return {
    schemaVersion: 2,
    generatedAt: '2026-12-16T00:00:00.000Z',
    providers: [{ id: 'openai', name: 'OpenAI', country: 'US' }],
    models,
  };
}

const generatedAt = new Date('2026-12-17T08:00:00Z');

describe('inferSpecialty', () => {
  it('reads the group from an OpenAI id, with the general model it is based on', () => {
    expect(inferSpecialty('gpt-6-luna-healthcare', 'openai')).toEqual({
      specialty: 'healthcare',
      basedOn: 'gpt-6-luna',
    });
    expect(inferSpecialty('gpt-6.2-astra-law', 'openai')).toEqual({
      specialty: 'legal',
      basedOn: 'gpt-6.2-astra',
    });
    expect(inferSpecialty('gpt-rosalind-research', 'openai')).toEqual({ specialty: 'life-sciences' });
    expect(inferSpecialty('gpt-6-rosalind', 'openai')).toEqual({ specialty: 'life-sciences' });
    expect(inferSpecialty('gpt-6-cyber', 'openai')).toEqual({ specialty: 'cybersecurity' });
    expect(inferSpecialty('gpt-5.5-cyber-preview', 'openai')).toEqual({ specialty: 'cybersecurity' });
  });

  it('leaves general models and other vendors alone', () => {
    expect(inferSpecialty('gpt-6-luna', 'openai')).toBeUndefined();
    expect(inferSpecialty('gpt-6.3-astra', 'openai')).toBeUndefined();
    expect(inferSpecialty('mai-cyber-1-flash', 'microsoft')).toBeUndefined();
    expect(inferSpecialty('fugu-cyber', 'sakana')).toBeUndefined();
  });
});

describe('capture rules for specialized models', () => {
  const rules = loadCaptureRules(ROOT);

  it('captures all four OpenAI groups', () => {
    for (const key of [
      'gpt-6-luna-healthcare',
      'gpt-6-astra-healthcare',
      'gpt-6.2-astra-law',
      'gpt-6-rosalind',
      'gpt-rosalind-research',
      'gpt-rosalind-discovery',
      'gpt-6-cyber',
      'gpt-5.6-cyber',
      'gpt-5.5-cyber-preview',
    ]) {
      expect(matchFamily(key, rules), key).not.toBeNull();
    }
  });

  it('still leaves out Codex, the duplicate gpt-5.5-cyber key and other vendors’ security models', () => {
    for (const key of [
      'gpt-5.3-codex',
      'gpt-5.5-cyber',
      'azure_ai/MAI-Cyber-1-Flash',
      'claude-mythos-1',
      'sakana/fugu-cyber',
    ]) {
      expect(matchFamily(key, rules), key).toBeNull();
    }
  });

  it('lists every one of the 17 models in the overrides, labeled and unscored', () => {
    const overrides = (
      JSON.parse(readFileSync(resolve(ROOT, 'data/pricing-overrides.json'), 'utf8')) as {
        models: Override[];
      }
    ).models.filter((o) => o.specialty !== undefined);
    expect(overrides.map((o) => o.id).sort()).toEqual(
      [
        'gpt-5.5-cyber-preview',
        'gpt-5.6-cyber',
        'gpt-6-astra-healthcare',
        'gpt-6-astra-law',
        'gpt-6-cyber',
        'gpt-6-luna-healthcare',
        'gpt-6-rosalind',
        'gpt-6.1-sol-healthcare',
        'gpt-6.1-terra-healthcare',
        'gpt-6.2-astra-healthcare',
        'gpt-6.2-astra-law',
        'gpt-6.2-cyber',
        'gpt-6.2-sol-healthcare',
        'gpt-6.3-astra-healthcare',
        'gpt-6.3-astra-law',
        'gpt-rosalind-discovery',
        'gpt-rosalind-research',
      ].sort(),
    );
    for (const o of overrides) {
      expect(o.capabilityIndex, o.id).toBeUndefined();
      expect(o.displayName, o.id).toContain(`(${specialtyInfo({ specialty: o.specialty })!.label})`);
      expect(o.vendorVerified, o.id).toBe(true);
      // Never blank: every one has limits, from a page, a twin, or a marked estimate.
      const inheritsFromTwin = o.basedOn !== undefined && o.contextWindow === undefined;
      expect(inheritsFromTwin || o.contextWindow !== undefined, o.id).toBe(true);
    }
  });
});

describe('merge: specialized models', () => {
  const litellm = fromLiteLLM(
    {
      'gpt-9-luna': row(0.1, 0.5),
      'gpt-9-luna-healthcare': row(0.1, 0.5, { max_input_tokens: 922000, max_output_tokens: 128000 }),
      'gpt-9-luna-law': row(0.2, 1),
      'gpt-9-cyber': row(20, 100),
    },
    allowlist,
  );
  // Yesterday's catalog: only the general model was published.
  const first = mergeCatalog({
    litellm: litellm.filter((rate) => rate.id === 'gpt-9-luna'),
    openrouter: new Map(),
    allowlist,
    overrides: [twinOverride],
    generatedAt: new Date('2026-12-16T08:00:00Z'),
  }).catalog;

  it('tags a new configuration by its id and gives it its twin’s limits, saying so', () => {
    const { catalog, review } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride],
      previous: first,
      generatedAt,
    });
    const health = catalog.models.find((m) => m.id === 'gpt-9-luna-healthcare');
    expect(health).toMatchObject({
      specialty: 'healthcare',
      basedOn: 'gpt-9-luna',
      access: SPECIALTIES.healthcare.access,
      contextWindow: 1_050_000,
      maxInput: 922_000,
      maxOutput: 128_000,
      limitsSource: twinOverride.limitsSource,
    });
    expect(health?.limitsNote).toContain('GPT-9 Luna');
    expect(health?.capabilityIndex).toBeUndefined();
    // Flagged once as new, naming its group.
    expect(review).toContainEqual(
      expect.objectContaining({ id: 'gpt-9-luna-healthcare', code: 'new-model', isNew: true }),
    );
    expect(review.find((r) => r.id === 'gpt-9-luna-healthcare')?.reason).toContain('Healthcare');
    expect([...validateCatalog(catalog), ...validateSpecialties(catalog)]).toEqual([]);
  });

  it('flags, but still publishes, a legal configuration priced differently from its twin', () => {
    const { catalog, review } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride],
      previous: first,
      generatedAt,
    });
    const law = catalog.models.find((m) => m.id === 'gpt-9-luna-law');
    expect(law?.specialty).toBe('legal');
    expect(law?.provenance.reviewCodes).toContain('specialty-price-differs');
    expect(review).toContainEqual(
      expect.objectContaining({ id: 'gpt-9-luna-law', code: 'specialty-price-differs', isNew: true }),
    );
    // Raised once: the next morning it is not new.
    const again = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride],
      previous: catalog,
      generatedAt: new Date('2026-12-18T08:00:00Z'),
    }).review;
    expect(again).toContainEqual(
      expect.objectContaining({ id: 'gpt-9-luna-law', code: 'specialty-price-differs', isNew: false }),
    );
  });

  it('never flags a healthcare configuration at its twin’s price', () => {
    const { review } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride],
      previous: first,
      generatedAt,
    });
    expect(review.filter((r) => r.code === 'specialty-price-differs').map((r) => r.id)).toEqual([
      'gpt-9-luna-law',
    ]);
  });

  it('keeps the needs-first-party-limits flag for a model with no twin and no override', () => {
    const { catalog, review } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride],
      previous: first,
      generatedAt,
    });
    expect(catalog.models.find((m) => m.id === 'gpt-9-cyber')).toBeUndefined();
    expect(review).toContainEqual(
      expect.objectContaining({ id: 'gpt-9-cyber', code: 'needs-first-party-limits' }),
    );
  });

  it('replaces estimated limits with the feed’s once it carries them, and flags it', () => {
    const estimated: Override = {
      id: 'gpt-9-cyber',
      providerId: 'openai',
      displayName: 'GPT-9 Cyber (Cybersecurity)',
      specialty: 'cybersecurity',
      contextWindow: 400_000,
      maxInput: 272_000,
      maxOutput: 128_000,
      limitsEstimated: true,
      limitsNote: "OpenAI has not published this model's limits; shown at a conservative estimate.",
    };
    const without = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride, estimated],
      generatedAt,
    }).catalog.models.find((m) => m.id === 'gpt-9-cyber');
    expect(without).toMatchObject({ contextWindow: 400_000, limitsEstimated: true });

    const withFeed = fromLiteLLM(
      { 'gpt-9-cyber': row(20, 100, { max_input_tokens: 922000, max_output_tokens: 128000 }) },
      allowlist,
    );
    const { catalog, review } = mergeCatalog({
      litellm: withFeed,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride, estimated],
      generatedAt,
    });
    const cyber = catalog.models.find((m) => m.id === 'gpt-9-cyber');
    expect(cyber).toMatchObject({ contextWindow: 1_050_000, maxInput: 922_000, maxOutput: 128_000 });
    expect(cyber?.limitsEstimated).toBeUndefined();
    expect(review).toContainEqual(
      expect.objectContaining({ id: 'gpt-9-cyber', code: 'estimated-limits-replaced' }),
    );
  });

  it('never scores a specialized model, even if an override gives it a score', () => {
    const { catalog } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist,
      overrides: [twinOverride, { id: 'gpt-9-luna-healthcare', capabilityIndex: 80 }],
      previous: first,
      generatedAt,
    });
    expect(catalog.models.find((m) => m.id === 'gpt-9-luna-healthcare')?.capabilityIndex).toBeUndefined();
  });
});

describe('validateSpecialties (pipeline-only)', () => {
  const twin = {
    id: 'gpt-9-luna',
    providerId: 'openai',
    displayName: 'GPT-9 Luna',
    status: 'current',
    contextWindow: 400000,
    pricing: { input: 1, output: 2 },
    tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
    capabilities: { reasoning: true, vision: true },
    provenance: { source: 'litellm', lastVerified: '2026-12-17' },
  } as Model;
  const health: Model = {
    ...twin,
    id: 'gpt-9-luna-healthcare',
    displayName: 'GPT-9 Luna (Healthcare)',
    specialty: 'healthcare',
    basedOn: 'gpt-9-luna',
    access: SPECIALTIES.healthcare.access,
  };

  it('accepts a well-formed pair', () => {
    expect(validateSpecialties(published([twin, health]))).toEqual([]);
  });

  it('refuses an unknown group', () => {
    expect(validateSpecialties(published([twin, { ...health, specialty: 'finance' }]))).toEqual([
      expect.stringContaining('specialty "finance" is not one of'),
    ]);
  });

  it('refuses a basedOn that names a missing model', () => {
    expect(validateSpecialties(published([health]))).toEqual([
      expect.stringContaining('basedOn "gpt-9-luna" is not a model in the catalog'),
    ]);
  });

  it('refuses a specialized model with no access note, a score, or an unexplained estimate', () => {
    const errors = validateSpecialties(
      published([
        twin,
        { ...health, access: undefined, capabilityIndex: 50, limitsEstimated: true } as Model,
      ]),
    );
    expect(errors).toEqual([
      expect.stringContaining('needs an access note'),
      expect.stringContaining('capabilityIndex must be unset'),
      expect.stringContaining('estimated limits need a limitsNote'),
    ]);
  });

  it('is not part of the validator installed apps run, so a later group never breaks them', () => {
    expect(validateCatalog(published([twin, { ...health, specialty: 'finance' }]))).toEqual([]);
    expect(specialtyInfo({ specialty: 'finance' })?.label).toBe('Specialized');
  });

  it('writes the one-line note from the twin when the price matches, else the group description', () => {
    expect(specialtyNote(health, twin)).toBe('A healthcare version of GPT-9 Luna, same price.');
    expect(specialtyNote({ ...health, pricing: { input: 2, output: 4 } }, twin)).toBe(
      SPECIALTIES.healthcare.description,
    );
    expect(specialtyNote(twin, undefined)).toBeUndefined();
  });
});
