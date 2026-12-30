import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

/** Must match ROLLOUT_GROUPS in updates/src/index.ts and scripts/lib/update-release.mjs. */
export const ROLLOUT_GROUPS = 20;
export const ROLLOUT_PARAM = 'rollout-group';

/** This phone's rollout group: one of twenty, drawn at random. */
export function drawRolloutGroup(random: () => number = Math.random): string {
  return String(Math.min(ROLLOUT_GROUPS - 1, Math.floor(random() * ROLLOUT_GROUPS)));
}

export function isRolloutGroup(value: string | undefined): boolean {
  return value !== undefined && /^\d{1,2}$/.test(value) && Number(value) < ROLLOUT_GROUPS;
}

/**
 * Draws this phone's rollout group once and lets expo-updates send it with
 * later update checks, so a new update can go to a share of phones first. The
 * number is shared by one phone in twenty and is never tied to anything else,
 * so it does not identify a phone. Returns the group, or null where updates do
 * not run (development, the web).
 */
export async function ensureRolloutGroup(random: () => number = Math.random): Promise<string | null> {
  if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return null;
  try {
    // An iPhone with none stored returns null here, whatever the type says.
    const stored = (await Updates.getExtraParamsAsync()) as Record<string, string> | null;
    const current = stored?.[ROLLOUT_PARAM];
    if (current && isRolloutGroup(current)) return current;
    const group = drawRolloutGroup(random);
    await Updates.setExtraParamAsync(ROLLOUT_PARAM, group);
    return group;
  } catch {
    // Without a group the phone simply gets each update once it is fully out.
    return null;
  }
}
