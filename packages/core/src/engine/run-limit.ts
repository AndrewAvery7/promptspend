import type { Model } from '../pricing/types';
import { conversationCost, type EngineOptions, type Workload } from './cost';

/**
 * Where to stop an agent that is not getting anywhere.
 *
 * Each step re-sends every step before it, so a run that goes on past its plan
 * costs more by the step. Half as many steps again leaves room for a hard task
 * and still ends a loop before it costs several times the plan.
 */
export const stopAfter = (plannedSteps: number): number => Math.ceil(Math.max(1, plannedSteps) * 1.5);

/** The last step whose request, and reply, the model still has room for. */
export function lastStepThatFits(model: Model, workload: Workload, reasoningMultiplier = 1): number {
  const output = Math.max(0, workload.outputTokens);
  const reply = Math.round(output * Math.max(1, reasoningMultiplier));
  const first = Math.max(0, workload.systemTokens) + Math.max(0, workload.userTokens);
  const added = Math.max(0, workload.followUpTokens ?? workload.userTokens) + output;
  const room = Math.min(model.contextWindow - reply, model.maxInput ?? Infinity);
  if (first > room) return 0;
  return added > 0 ? Math.floor((room - first) / added) + 1 : Infinity;
}

export interface RunBuildUp {
  /** What each step adds to the bill, paid tool calls included. */
  steps: number[];
  /** How many of them were planned; the rest are a run that keeps going. */
  planned: number;
  /** The run as planned: the first `planned` steps, added up. */
  plannedCost: number;
  /** Every step, added up. */
  total: number;
  /** The last step the model has room for. */
  fits: number;
}

/**
 * One agent run, step by step, to where it should be stopped.
 *
 * Tools paid by the call belong to the run rather than to a step, so they are
 * spread evenly over the planned steps, and a longer run goes on making them at
 * the same rate.
 */
export function runBuildUp(
  model: Model,
  workload: Workload,
  options: Partial<EngineOptions> = {},
): RunBuildUp {
  const planned = Math.max(1, Math.floor(workload.turns));
  const fits = lastStepThatFits(model, workload, options.reasoningMultiplier);
  const stop = Math.max(planned, Math.min(stopAfter(planned), fits));
  const run = conversationCost(model, { ...workload, turns: planned }, options);
  const longer = conversationCost(model, { ...workload, turns: stop }, options);
  const calls = run.toolCost / planned;
  const extra = longer.turnCosts.slice(planned);
  if (extra.length > 0) {
    // One step on its own has nothing to save for the next, so going on also
    // costs what saving it adds. That belongs to the step that made it needed.
    const before = longer.turnCosts.slice(0, planned);
    extra[0] = (extra[0] ?? 0) + sum(before) - sum(run.turnCosts);
  }
  const steps = [...run.turnCosts, ...extra].map((cost) => cost + calls);
  return { steps, planned, plannedCost: run.total, total: sum(steps), fits };
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

/** The next round figure up: 0.976 becomes 1, and 0.121 becomes 0.15. */
export function roundLimit(dollars: number): number {
  if (!(dollars > 0)) return 0;
  const unit = 10 ** Math.floor(Math.log10(dollars)) / 2;
  // toPrecision drops the binary tail, before rounding up and after.
  return Number((Math.ceil(Number((dollars / unit).toPrecision(9))) * unit).toPrecision(3));
}
