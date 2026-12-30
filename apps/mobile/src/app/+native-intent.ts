import { appPathFor } from '@/lib/websiteLinks';

/** Expo Router calls this with every link the phone opens the app with. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return appPathFor(path);
  } catch {
    return path;
  }
}
