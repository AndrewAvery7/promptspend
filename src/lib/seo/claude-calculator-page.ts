/**
 * The data behind `/claude-token-cost-calculator/`: every Claude model the
 * catalog still lists, with the rates in force on the build date.
 *
 * Built from the same page set as the model pages, so a model added to the
 * catalog is in the calculator the same day and no price is written here.
 */
import type { Pricing, TokenizerSpec } from '../pricing/types';
import type { ClaudeUsage } from '../claude-cost';
import type { PageSet } from './pages';

export interface ClaudeModel {
  id: string;
  name: string;
  path: string;
  pricing: Pricing;
  tokenizer: TokenizerSpec;
}

export interface ClaudeCalculatorInput {
  /** Newest version first. */
  models: ClaudeModel[];
  /** The model the calculator opens on: the newest Sonnet, or the newest model. */
  selected: ClaudeModel | undefined;
}

/** What the calculator opens with: a short prompt and reply, nothing cached. */
export const CLAUDE_DEFAULTS: ClaudeUsage & { requests: number } = {
  input: 2_000,
  cacheWrite: 0,
  cacheRead: 0,
  output: 500,
  ttl: '5m',
  batch: false,
  requests: 10_000,
};

const version = (name: string): number => Number(/(\d+(?:\.\d+)?)$/.exec(name)?.[1] ?? 0);

export function claudeCalculatorInput(set: PageSet): ClaudeCalculatorInput {
  const models = set.models
    .filter((page) => page.provider?.id === 'anthropic' && page.model.status !== 'deprecated')
    .map((page) => ({
      id: page.model.id,
      name: page.model.displayName,
      path: page.path,
      pricing: page.effective,
      tokenizer: page.model.tokenizer,
    }))
    .sort(
      (a, b) =>
        version(b.name) - version(a.name) ||
        a.pricing.input - b.pricing.input ||
        a.name.localeCompare(b.name),
    );
  return { models, selected: models.find((m) => m.name.includes('Sonnet')) ?? models[0] };
}
