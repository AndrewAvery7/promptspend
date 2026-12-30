/** The page builder's side of slugs. The slugs themselves are shared with the app, which opens these pages' links. */

export { modelSlug, slugify } from '../../../packages/core/src/url/slug';

/**
 * Throw if two different ids produce the same slug.
 *
 * Called by the page builder before anything is written. A collision is not a
 * runtime condition to recover from — it means two pages would compete for one
 * URL, and the right response is to notice at build time and rename.
 */
export function assertUniqueSlugs(entries: readonly { id: string; slug: string }[], kind: string): void {
  const byslug = new Map<string, string[]>();
  for (const entry of entries) {
    byslug.set(entry.slug, [...(byslug.get(entry.slug) ?? []), entry.id]);
  }
  const collisions = [...byslug.entries()].filter(([, ids]) => ids.length > 1);
  if (collisions.length > 0) {
    const detail = collisions.map(([slug, ids]) => `  ${slug} <- ${ids.join(', ')}`).join('\n');
    throw new Error(`Two ${kind} ids produce the same URL slug:\n${detail}`);
  }
}

/**
 * The two halves of a comparison URL, always in the same order.
 *
 * Sorting means `a-vs-b` and `b-vs-a` cannot both exist. Two URLs holding the
 * same comparison would split whatever either of them earned, and search
 * engines would pick one arbitrarily.
 */
export function comparisonSlug(left: string, right: string): string {
  const [first, second] = [left, right].sort((a, b) => a.localeCompare(b));
  return `${first}-vs-${second}`;
}
