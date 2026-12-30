/**
 * What every box that takes text carries, so that Microsoft Clarity learns
 * nothing from it.
 *
 * Clarity masks a box in its recording but still sends a short code worked out
 * from the contents, and `data-clarity-mask` does not stop that (found
 * 2026-12-29: an amount came back from its code in two seconds). What does stop
 * it: Clarity treats a box as confidential when any attribute value on it holds
 * a word such as "secret", and then sends neither the code nor the length.
 *
 * The value MUST contain "secret"; the name is only for people. Microsoft does
 * not document this, so it can change without notice. The tag itself is
 * untouched. `tests/browsers/real-tags.spec.ts` types into every kind of box
 * with the real tags running, on each change and daily on the live site.
 */
export const PRIVATE_BOX = { 'data-no-clarity': 'secret' } as const;

/** The same, for pages written as HTML. */
export const PRIVATE_BOX_HTML = 'data-no-clarity="secret"';
