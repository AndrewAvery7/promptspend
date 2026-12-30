import {
  MAX_SAVED_SCENARIOS,
  createPersistedLaunchState,
  parsePersistedLaunchState,
} from '@/state/launchPersistence';
import type { SavedScenario } from '@/state/useLaunchState';

export { MAX_SAVED_SCENARIOS };
const MAX_WATCHED = 100;
/** Fifty scenarios are about 30 KB; anything this large is some other file. */
export const MAX_SAVED_DATA_BYTES = 1_000_000;

export interface SavedData {
  favorites: string[];
  savedScenarios: SavedScenario[];
}

export interface SavedDataMerge extends SavedData {
  addedScenarios: number;
  addedWatched: number;
  /** Scenarios that did not fit under the limit. */
  leftOut: number;
}

/** Adds a scenario at the top. A full list is never trimmed unless the person said so. */
export function addScenario(
  scenarios: readonly SavedScenario[],
  scenario: SavedScenario,
  replaceOldest = false,
): SavedScenario[] {
  const others = scenarios.filter((item) => item.id !== scenario.id);
  if (others.length >= MAX_SAVED_SCENARIOS && !replaceOldest) {
    throw new Error(`you have ${MAX_SAVED_SCENARIOS} saved scenarios. Remove one first.`);
  }
  return [scenario, ...others].slice(0, MAX_SAVED_SCENARIOS);
}

/** The file someone keeps or moves to another phone: numbers and model names, never pasted text. */
export function savedDataFile({ favorites, savedScenarios }: SavedData, now = new Date()): string {
  const state = createPersistedLaunchState({ favorites, onboardingComplete: true, savedScenarios });
  return JSON.stringify(
    {
      app: 'PromptSpend',
      exportedAt: now.toISOString(),
      favorites: state.favorites,
      savedScenarios: state.savedScenarios,
      version: state.version,
    },
    null,
    2,
  );
}

/** Every value is checked exactly as strictly as what the app reads from its own storage. */
export function readSavedDataFile(text: string): SavedData {
  let value: unknown = null;
  try {
    value = JSON.parse(text);
  } catch {
    // Falls through to the one message below.
  }
  const isOurs =
    typeof value === 'object' && value !== null && (value as { app?: unknown }).app === 'PromptSpend';
  const state = isOurs ? parsePersistedLaunchState(value) : null;
  if (!state) throw new Error('This is not a PromptSpend saved-data file.');
  return { favorites: state.favorites, savedScenarios: state.savedScenarios };
}

/** Adds what is missing and changes nothing that is already here. */
export function mergeSavedData(current: SavedData, incoming: SavedData): SavedDataMerge {
  const known = new Set(current.savedScenarios.map((scenario) => scenario.id));
  const fresh = incoming.savedScenarios.filter(
    (scenario) => !known.has(scenario.id) && known.add(scenario.id),
  );
  const added = fresh.slice(0, Math.max(0, MAX_SAVED_SCENARIOS - current.savedScenarios.length));
  const favorites = [...new Set([...current.favorites, ...incoming.favorites])].slice(0, MAX_WATCHED);
  return {
    addedScenarios: added.length,
    addedWatched: favorites.length - current.favorites.length,
    favorites,
    leftOut: fresh.length - added.length,
    savedScenarios: [...current.savedScenarios, ...added],
  };
}

export function mergeSummary({ addedScenarios, addedWatched, leftOut }: SavedDataMerge): string {
  if (addedScenarios + addedWatched + leftOut === 0) return 'Everything in that file is already here.';
  const count = (value: number, one: string) => `${value} ${one}${value === 1 ? '' : 's'}`;
  const added = `Added ${count(addedScenarios, 'saved scenario')} and ${count(addedWatched, 'watched model')}.`;
  return leftOut === 0
    ? added
    : `${added} ${count(leftOut, 'scenario')} did not fit: this device keeps up to ${MAX_SAVED_SCENARIOS}.`;
}
