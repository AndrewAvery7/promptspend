import { Platform } from 'react-native';
import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';

/** Where the phone opens the app after text was shared to it: `promptspend://expo-sharing`. */
export const isShareAddress = (path: string): boolean => /^(?:[a-z][\w.-]*:)?\/*expo-sharing\b/i.test(path);

/**
 * Text another app shared into this one, or null. It can be read once: the
 * phone's copy is deleted before the text is used. (An iPhone hands it over
 * through a small file the app and its share button have in common; an Android
 * phone hands it over in memory.) From here it is treated as pasted text:
 * priced on the phone, never sent, never saved.
 */
export function takeSharedText(): string | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    const shared = getSharedPayloads();
    if (!shared.length) return null;
    clearSharedPayloads();
    const text = shared.flatMap(({ shareType, value }) => (shareType === 'text' && value ? [value] : []));
    return text.join('\n\n').trim() || null;
  } catch {
    return null;
  }
}
