import {
  estimateTokens,
  priceModel,
  rankRows,
  type ComparisonRow,
  type EngineOptions,
  type Model,
  type Scale,
  type Workload,
} from '@promptspend/core';
import { hasExactTokenizer } from '@promptspend/core/tokenize/exact';

export const MAX_PASTE_CHARS = 200_000;

export type PromptFieldKey = 'system' | 'user' | 'output';
export type PromptInputMode = 'tokens' | 'text';

export interface PromptInputFieldState {
  mode: PromptInputMode;
  text: string;
  /** The text's count with OpenAI's own token list, once it is ready. */
  openAiTokens?: number;
}

export type PromptInputState = Record<PromptFieldKey, PromptInputFieldState>;

export type NumericPromptValues = Workload;

export function createDefaultPromptInputs(): PromptInputState {
  return {
    system: { mode: 'tokens', text: '' },
    user: { mode: 'tokens', text: '' },
    output: { mode: 'tokens', text: '' },
  };
}

/** Native maxLength is the first guard; this also protects non-UI callers. */
export function clampPromptText(text: string): string {
  return text.slice(0, MAX_PASTE_CHARS);
}

export function promptFieldTokens(
  state: PromptInputFieldState,
  fallbackTokens: number,
  model: Model,
): number {
  if (state.mode !== 'text') return fallbackTokens;
  return isExactCount(state, model) ? state.openAiTokens! : estimateOnce(state.text, model);
}

/**
 * A list priced for one workload asks for the same text hundreds of times, and
 * most models count alike. Only the last few texts are kept, and only in memory.
 */
const estimates = new Map<string, Map<string, number>>();

function estimateOnce(text: string, model: Model): number {
  let counts = estimates.get(text);
  if (!counts) {
    if (estimates.size >= 3) estimates.delete(estimates.keys().next().value!);
    counts = new Map();
    estimates.set(text, counts);
  }
  const key = JSON.stringify(model.tokenizer);
  const known = counts.get(key);
  if (known !== undefined) return known;
  const count = estimateTokens(text, model.tokenizer);
  counts.set(key, count);
  return count;
}

/** Whether `promptFieldTokens` counts this field's text rather than estimating it. */
export function isExactCount(state: PromptInputFieldState, model: Model): boolean {
  return state.mode === 'text' && state.openAiTokens !== undefined && hasExactTokenizer(model.tokenizer);
}

/** The typed state together with whatever exact counts are ready for it. */
export function withExactTokens(
  inputs: PromptInputState,
  counts: ReadonlyMap<string, number | null>,
): PromptInputState {
  const field = ({ mode, text }: PromptInputFieldState): PromptInputFieldState => {
    const openAiTokens = mode === 'text' ? counts.get(text) : undefined;
    return typeof openAiTokens === 'number' ? { mode, text, openAiTokens } : { mode, text };
  };
  return { system: field(inputs.system), user: field(inputs.user), output: field(inputs.output) };
}

/** Resolve one model's workload without exposing the underlying text. */
export function workloadForModel(
  model: Model,
  inputs: PromptInputState,
  values: NumericPromptValues,
): Workload {
  return {
    systemTokens: promptFieldTokens(inputs.system, values.systemTokens, model),
    userTokens: promptFieldTokens(inputs.user, values.userTokens, model),
    outputTokens: promptFieldTokens(inputs.output, values.outputTokens, model),
    turns: values.turns,
  };
}

/**
 * Price pasted text with every model's own tokenizer profile, then normalize
 * the rows against the true cheapest result.
 */
export function compareModelsForInputs(
  models: readonly Model[],
  inputs: PromptInputState,
  values: NumericPromptValues,
  scale: Scale,
  options: Partial<EngineOptions> = {},
): ComparisonRow[] {
  return rankRows(
    models.map((model) => priceModel(model, workloadForModel(model, inputs, values), scale, options)),
  );
}
