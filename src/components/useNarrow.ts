import { useSyncExternalStore } from 'react';

/** Below this width a table row is laid out as a price row (app.css uses the same number). */
const NARROW = '(max-width: 639px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia?.(NARROW);
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
}

/**
 * Whether the window is phone-width, for the few things a stylesheet cannot do:
 * how many rows are drawn, and which of two blocks comes first in the document.
 */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(NARROW)?.matches ?? false,
    () => false,
  );
}
