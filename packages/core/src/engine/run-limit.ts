/**
 * Where to stop an agent that is not getting anywhere.
 *
 * Each step re-sends every step before it, so a run that goes on past its plan
 * costs more by the step. Half as many steps again leaves room for a hard task
 * and still ends a loop before it costs several times the plan.
 */
export const stopAfter = (plannedSteps: number): number => Math.ceil(Math.max(1, plannedSteps) * 1.5);

/** The next round figure up: 0.976 becomes 1, and 0.121 becomes 0.15. */
export function roundLimit(dollars: number): number {
  if (!(dollars > 0)) return 0;
  const unit = 10 ** Math.floor(Math.log10(dollars)) / 2;
  // toPrecision drops the binary tail, before rounding up and after.
  return Number((Math.ceil(Number((dollars / unit).toPrecision(9))) * unit).toPrecision(3));
}
