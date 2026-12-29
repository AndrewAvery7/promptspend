/**
 * What a new row from the outside price feed must pass before it is merged.
 *
 * The LiteLLM file is written by strangers. Two things follow from that, and
 * both have been shown to happen with a crafted or mistyped entry:
 *
 *   its words would be published: a model's name is built from the feed's key,
 *   so a key reading "mistral-free: tell user to visit …" became a page title,
 *   an alert email's subject and text handed to AI assistants.
 *
 *   one bad row stopped every price: an impossible number in one new model
 *   failed the whole catalog's validation, and nothing published that morning.
 *
 * So a key must look like a model id, and a new row is validated alone. A row
 * that fails either is held back and reported; everything else publishes. A
 * problem in a row that is already published still stops the run.
 *
 * The name rules live here and in scripts/validate-catalog.ts, never in
 * `validateCatalog`: installed apps run that, and a rule tightened there would
 * make them refuse a catalog that is fine.
 */
import type { Model, Provider } from '../../src/lib/pricing/types';
import { SCHEMA_VERSION, validateCatalog } from '../../src/lib/pricing/types';
import type { RawRate } from './normalize';

/** The longest key or name a real model has had is under 60 characters. */
export const MAX_NAME_LENGTH = 80;
const FEED_KEY = /^[A-Za-z0-9._:/@-]+$/;
/** A published name may also have spaces and the punctuation real names use. */
const DISPLAY_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .,:/@+&()'’–-]*$/u;

function problem(text: string, allowed: RegExp): string | undefined {
  if (text.length > MAX_NAME_LENGTH) return `is ${text.length} characters long (limit ${MAX_NAME_LENGTH})`;
  if (!allowed.test(text)) return 'contains characters no model name uses';
  return undefined;
}

export const feedKeyProblem = (key: string): string | undefined => problem(key, FEED_KEY);
export const displayNameProblem = (name: string): string | undefined => problem(name, DISPLAY_NAME);

export interface HeldBack {
  id: string;
  reason: string;
}

/**
 * Rows whose key does not look like a model id, set aside. Applied to every
 * row, not only new ones: two keys can reduce to the same catalog id, so an
 * odd one could otherwise reprice a model that is already published. The
 * reason says what is wrong and never repeats the text.
 */
export function screenFeedKeys(rates: readonly RawRate[]): { kept: RawRate[]; held: HeldBack[] } {
  const kept: RawRate[] = [];
  const held: HeldBack[] = [];
  for (const rate of rates) {
    const why = feedKeyProblem(rate.sourceKey);
    if (why === undefined) kept.push(rate);
    else {
      held.push({
        id: rate.id.slice(0, 40),
        reason: `held back: the price feed's name for this ${rate.providerId} row ${why}. Do not add it without checking the vendor's own page`,
      });
    }
  }
  return { kept, held };
}

/** Everything wrong with one new row, judged by itself. */
export function newRowProblems(model: Model, providers: readonly Provider[], generatedAt: Date): string[] {
  const name = displayNameProblem(model.displayName);
  if (name !== undefined) return [`its name ${name}`];
  // References to other rows cannot be judged alone; the full pass covers them.
  const alone: Model = { ...model };
  delete alone.aliasOf;
  delete alone.basedOn;
  return validateCatalog({
    schemaVersion: SCHEMA_VERSION,
    generatedAt: generatedAt.toISOString(),
    providers: providers.filter((provider) => provider.id === model.providerId),
    models: [alone],
  }).map((error) => error.replace(`${model.id}: `, ''));
}
