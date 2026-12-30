import { SCENARIO_PRESETS, type SavedScenario, type WorkloadState } from '@/state/useLaunchState';

const SHAPE = ['conversationsPerDay', 'outputTokens', 'systemTokens', 'turns', 'userTokens'] as const;

/** A name that says what was saved: the example it still matches, or the model. */
export function suggestScenarioName(
  workload: WorkloadState,
  modelName: string,
  saved: readonly Pick<SavedScenario, 'name'>[],
): string {
  const preset = SCENARIO_PRESETS.find((candidate) =>
    SHAPE.every((key) => candidate.workload[key] === workload[key]),
  );
  const name = preset?.label ?? `${modelName} estimate`;
  const taken = new Set(saved.map((scenario) => scenario.name));
  if (!taken.has(name)) return name;
  let number = 2;
  while (taken.has(`${name} ${number}`)) number += 1;
  return `${name} ${number}`;
}
