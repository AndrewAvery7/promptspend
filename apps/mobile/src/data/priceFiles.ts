import { Platform } from 'react-native';

/**
 * Where the last good price downloads are kept: the app's own documents
 * folder. Until 0.2.6 they were in the cache folder, which the phone may empty
 * whenever it wants space, so a phone could go offline with no prices at all.
 */
export async function readPriceFile(name: string): Promise<unknown> {
  if (Platform.OS === 'web') return null;
  const { File, Paths } = await import('expo-file-system');
  for (const folder of [Paths.document, Paths.cache]) {
    const file = new File(folder, name);
    if (file.exists) return JSON.parse(await file.text()) as unknown;
  }
  return null;
}

export async function writePriceFile(name: string, value: unknown): Promise<void> {
  if (Platform.OS === 'web') return;
  const { File, Paths } = await import('expo-file-system');
  new File(Paths.document, name).write(JSON.stringify(value));
  const old = new File(Paths.cache, name);
  if (old.exists) old.delete();
}

/** Said whenever a price file held models this version of the app cannot read. */
export function skippedNotice(skipped: readonly string[]): string | null {
  if (skipped.length === 0) return null;
  return skipped.length === 1
    ? 'One model is not shown because this version of the app cannot read its price. Updating the app may bring it back.'
    : `${skipped.length} models are not shown because this version of the app cannot read their prices. Updating the app may bring them back.`;
}
