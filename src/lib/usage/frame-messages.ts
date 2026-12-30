/**
 * All that passes between `/check-a-bill/` and the sealed frame its bill is
 * read in. Nothing about the bill may ever be added to `FromFrame`: every
 * script on the page, Microsoft Clarity's included, can listen to it.
 */
export type FromFrame =
  /** The frame is up, or wants the prices again after they failed to load. */
  | { bill: 'prices?' }
  /** How tall the frame wants to be, in steps of `HEIGHT_STEP`. */
  | { bill: 'height'; height: number };

export type ToFrame =
  /** Our public price list as text, or null when it could not be loaded. */
  | { bill: 'prices'; prices: string | null }
  /** The page's light or dark setting and colors. */
  | { bill: 'look'; look: Record<string, string> };

/** Coarse on purpose: an exact height would tell the page how many rows a bill has. */
export const HEIGHT_STEP = 100;
