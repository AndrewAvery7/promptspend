import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Catalog } from '../pricing/catalog';
import type { Model, PricingCatalog } from '../pricing/types';
import { findCheaperModels, DEFAULT_WORKLOAD, DEFAULT_SCALE } from './cheaper';

let catalog: Catalog;

beforeAll(() => {
  const raw = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../public/data/pricing.json'), 'utf8'),
  ) as PricingCatalog;
  catalog = new Catalog(raw);
});

const model = (id: string): Model => {
  const found = catalog.get(id);
  if (!found) throw new Error(`${id} is not in the catalog`);
  return found;
};

describe('findCheaperModels', () => {
  it('returns only models that actually cost less', () => {
    const expensive = [...catalog.primaryModels].sort((a, b) => b.pricing.output - a.pricing.output)[0]!;
    const result = findCheaperModels(catalog, expensive);

    expect(result.targetRow).toBeDefined();
    for (const row of result.cheaper) {
      expect(row.scaled.perMonth, row.model.id).toBeLessThan(result.targetRow!.scaled.perMonth);
    }
  });

  it('orders them cheapest first', () => {
    const expensive = [...catalog.primaryModels].sort((a, b) => b.pricing.output - a.pricing.output)[0]!;
    const costs = findCheaperModels(catalog, expensive).cheaper.map((r) => r.scaled.perMonth);
    expect([...costs].sort((a, b) => a - b)).toEqual(costs);
  });

  it('never offers a routing alias as an alternative', () => {
    // An alias and its target are one purchasable model. Offering `gpt-5.6` as a
    // saving over `gpt-5.6-sol` would be offering someone what they already have.
    for (const target of catalog.primaryModels.slice(0, 8)) {
      for (const row of findCheaperModels(catalog, target).cheaper) {
        expect(row.model.aliasOf, `${target.id} was offered the alias ${row.model.id}`).toBeUndefined();
      }
    }
  });

  it('never offers the target as an alternative to itself', () => {
    const target = model('gpt-5');
    expect(findCheaperModels(catalog, target).cheaper.map((r) => r.model.id)).not.toContain('gpt-5');
  });

  it('excludes stale and non-current rows', () => {
    for (const target of catalog.primaryModels.slice(0, 8)) {
      for (const row of findCheaperModels(catalog, target).cheaper) {
        expect(row.model.status, row.model.id).toBe('current');
        expect(row.model.provenance.stale, row.model.id).not.toBe(true);
      }
    }
  });
});

describe('the capability bar', () => {
  it('defaults to the target’s own index and excludes anything below it', () => {
    const target = catalog.primaryModels.find((m) => m.capabilityIndex !== undefined);
    expect(target, 'catalog has no scored model').toBeDefined();

    const result = findCheaperModels(catalog, target!);
    expect(result.capabilityBar).toBe(target!.capabilityIndex);
    for (const row of result.cheaper) {
      expect(row.model.capabilityIndex, row.model.id).toBeGreaterThanOrEqual(target!.capabilityIndex!);
    }
  });

  it('excludes unscored models rather than assuming they clear the bar', () => {
    // A model that *might* be worse is not an answer to "what is cheaper and as
    // good". The index is illustrative, so an absent one cannot be defaulted.
    const target = catalog.primaryModels.find((m) => m.capabilityIndex !== undefined)!;
    for (const row of findCheaperModels(catalog, target).cheaper) {
      expect(row.model.capabilityIndex, row.model.id).toBeDefined();
    }
  });

  it('applies no bar when the target has no index', () => {
    const unscored = catalog.primaryModels.find((m) => m.capabilityIndex === undefined);
    if (!unscored) return;
    expect(findCheaperModels(catalog, unscored).capabilityBar).toBeUndefined();
  });

  it('explains itself rather than returning bare emptiness when nothing qualifies', () => {
    const result = findCheaperModels(catalog, model('gpt-5'), { minCapability: 101 });
    expect(result.cheaper).toEqual([]);
    expect(result.note).toContain('illustrative');
  });
});

describe('defaults', () => {
  it('models a conversation with history rather than a single turn', () => {
    // The workload is chosen to exercise history compounding; a one-turn
    // default would hide the effect the comparison exists to reveal.
    expect(DEFAULT_WORKLOAD.turns).toBeGreaterThan(1);
    expect(DEFAULT_SCALE.conversationsPerDay).toBeGreaterThan(0);
  });

  it('honors a caller-supplied workload', () => {
    const target = model('gpt-5');
    const heavy = findCheaperModels(catalog, target, {
      workload: { ...DEFAULT_WORKLOAD, outputTokens: DEFAULT_WORKLOAD.outputTokens * 100 },
    });
    const light = findCheaperModels(catalog, target);
    expect(heavy.targetRow!.scaled.perMonth).toBeGreaterThan(light.targetRow!.scaled.perMonth);
  });
});

describe('specialized models (healthcare, legal, life sciences, cybersecurity)', () => {
  /** The published catalog's general models plus specialized test rows built
   *  from real general ones (the catalog's own specialized rows are set aside,
   *  so the daily sync adding more cannot change these answers). */
  function withSpecialized(): Catalog {
    const raw = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../../../public/data/pricing.json'), 'utf8'),
    ) as PricingCatalog;
    const luna = raw.models.find((m) => m.id === 'gpt-6-luna')!;
    const astra = raw.models.find((m) => m.id === 'gpt-6-astra')!;
    const specialized: Model[] = [
      // Half the price of its twin, so it would win any cheaper search it entered.
      {
        ...luna,
        id: 'test-luna-healthcare',
        displayName: 'GPT-6 Luna (Healthcare)',
        specialty: 'healthcare',
        basedOn: 'gpt-6-luna',
        pricing: { ...luna.pricing, input: luna.pricing.input / 2, output: luna.pricing.output / 2 },
        capabilityIndex: undefined,
      },
      {
        ...astra,
        id: 'test-astra-healthcare',
        displayName: 'GPT-6 Astra (Healthcare)',
        specialty: 'healthcare',
        basedOn: 'gpt-6-astra',
        capabilityIndex: undefined,
      },
      {
        ...astra,
        id: 'test-cyber',
        displayName: 'GPT-6 Cyber (Cybersecurity)',
        specialty: 'cybersecurity',
        pricing: { input: 0.01, output: 0.02 },
        capabilityIndex: undefined,
      },
    ];
    const general = raw.models.filter((m) => m.specialty === undefined);
    return new Catalog({ ...raw, models: [...general, ...specialized] });
  }

  it('never offers a specialized model as a swap for a general one', () => {
    const cat = withSpecialized();
    for (const target of cat.selectableModels.filter((m) => m.specialty === undefined)) {
      for (const row of findCheaperModels(cat, target).cheaper) {
        expect(row.model.specialty, `${target.id} was offered ${row.model.id}`).toBeUndefined();
      }
      // With no capability bar at all, the rule still holds.
      for (const row of findCheaperModels(cat, target, { minCapability: 0 }).cheaper) {
        expect(row.model.specialty, `${target.id} was offered ${row.model.id}`).toBeUndefined();
      }
    }
  });

  it('never offers a general model, or another group, as a swap for a specialized one', () => {
    const cat = withSpecialized();
    const result = findCheaperModels(cat, cat.get('test-astra-healthcare')!);
    expect(result.cheaper.map((r) => r.model.id)).toEqual(['test-luna-healthcare']);
    expect(findCheaperModels(cat, cat.get('test-cyber')!).cheaper).toEqual([]);
  });

  it('keeps them out of the headline price spread, which compares general-purpose models', () => {
    const cat = withSpecialized();
    const spread = cat.rateSpread()!;
    expect(spread.cheapest.specialty).toBeUndefined();
    expect(spread.priciest.specialty).toBeUndefined();
  });

  it('shows them in the picker by default, hides them on request, and search always finds them', () => {
    const cat = withSpecialized();
    const ids = (groups: ReturnType<Catalog['byProvider']>) =>
      groups.flatMap((g) => g.models.map((m) => m.id));
    expect(ids(cat.byProvider())).toContain('test-luna-healthcare');
    expect(ids(cat.byProvider('', [], { specialized: false }))).not.toContain('test-luna-healthcare');
    expect(ids(cat.byProvider('healthcare', [], { specialized: false }))).toEqual(
      expect.arrayContaining(['test-luna-healthcare', 'test-astra-healthcare']),
    );
    expect(ids(cat.byProvider('cybersecurity', [], { specialized: false }))).toContain('test-cyber');
  });
});
