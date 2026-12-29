/**
 * One line for screen readers, always on the page (`LiveStatus`).
 *
 * A live region that is created with its words already in it, as a toast is, is
 * often not read at all; one that was there first is. So every message goes
 * through the same permanent line: the new cost, search counts, refusals.
 */
let write: ((message: string) => void) | null = null;

export function announce(message: string): void {
  write?.(message);
}

/** For `LiveStatus` alone: where the words go. Returns the undo. */
export function onAnnounce(writer: (message: string) => void): () => void {
  write = writer;
  return () => {
    if (write === writer) write = null;
  };
}
