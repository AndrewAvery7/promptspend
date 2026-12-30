import { isShareAddress } from '@/lib/sharedText';
import { appPathFor } from '@/lib/websiteLinks';

/** Expo Router calls this with every link the phone opens the app with. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    // The text itself is picked up by `SharedText`; it is never part of an address.
    if (isShareAddress(path)) return '/estimate?paste=1';
    return appPathFor(path);
  } catch {
    return path;
  }
}
