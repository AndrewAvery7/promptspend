/**
 * One pasted text, the app and the website: the same counts, the same labels
 * and the same bill for every tokenizer family.
 *
 * The two count with separate code (the website in a worker, the app in short
 * slices on its one thread), so nothing but this keeps them from drifting.
 */
import o200k from 'js-tiktoken/ranks/o200k_base';
import { describe, expect, it } from 'vitest';
import pricing from '../../../public/data/pricing.json';
import {
  compareModelsForInputs,
  createDefaultPromptInputs,
  isExactCount,
  withExactTokens,
} from '../../../apps/mobile/src/lib/promptInput';
import { createExactCounter } from '../../../packages/core/src/tokenize/exact';
import { O200K_GOLDEN } from '../../../packages/core/src/tokenize/golden';
import { priceModel, rankRows } from '@/lib/engine/cost';
import { Catalog } from '@/lib/pricing/catalog';
import type { Model, PricingCatalog } from '@/lib/pricing/types';
import { countTokens } from '@/lib/tokenize';
import { DEFAULT_SCENARIO, decodeScenario } from '@/lib/url/scenario';
import worked from '../../../packages/core/src/engine/worked-bills.json';

const catalog = new Catalog(pricing as PricingCatalog);

/** One model per way of counting, so a new family is covered the day it arrives. */
const families = [
  ...new Map(
    catalog.selectableModels.map((model) => [JSON.stringify(model.tokenizer), model] as const),
  ).values(),
];

const TEXTS = [
  ...O200K_GOLDEN,
  { name: 'long prompt', text: 'Answer from the attached policy, and quote the clause. '.repeat(400) },
];

const options = { asOf: new Date('2026-12-29T12:00:00Z'), cachedInputShare: 0.5 };
const counter = createExactCounter(o200k, 1_000);

describe('the same pasted text in the app and on the website', () => {
  it('covers exact and estimated families', () => {
    expect(families.some(({ tokenizer }) => tokenizer.kind === 'tiktoken')).toBe(true);
    expect(families.length).toBeGreaterThan(2);
  });

  it.each(TEXTS)('gives one bill for the $name text', async ({ text }) => {
    const typed = createDefaultPromptInputs();
    typed.system = { mode: 'text', text };
    const tokens = await (await counter).count(text, { limitMs: Infinity });
    const inputs = withExactTokens(typed, new Map([[text, tokens]]));
    const app = compareModelsForInputs(families, inputs, DEFAULT_SCENARIO, DEFAULT_SCENARIO, options);

    const counts = await Promise.all(families.map((model) => countTokens(text, model)));
    const website = rankRows(
      families.map((model, at) =>
        priceModel(
          model,
          { ...DEFAULT_SCENARIO, systemTokens: counts[at]!.tokens },
          DEFAULT_SCENARIO,
          options,
        ),
      ),
    );

    expect(app.map((row) => [row.model.id, row.scaled.perMonth])).toEqual(
      website.map((row) => [row.model.id, row.scaled.perMonth]),
    );
    families.forEach((model, at) => {
      expect(isExactCount(inputs.system, model), model.id).toBe(counts[at]!.method === 'exact');
    });
  });
});

describe('three worked examples, as the website shows them', () => {
  // The app's own test, sharedBills-test.tsx, reads the same file.
  it.each(worked.examples)('$name', ({ link, perMonth }) => {
    const scenario = decodeScenario(link);
    const model = worked.models.find(({ id }) => id === scenario.modelIds[0]) as Model;
    const bill = priceModel(model, scenario, scenario, { ...scenario, asOf: new Date(worked.asOf) });
    expect(bill.scaled.perMonth).toBeCloseTo(perMonth, 6);
  });
});
