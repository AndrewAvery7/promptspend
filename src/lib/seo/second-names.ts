/**
 * Why the price file has more rows than the site counts models.
 *
 * A vendor can sell one model under two API names: `gpt-5.6` is billed as, and
 * answered by, GPT-5.6 Sol. The file keeps a row for each name, so a lookup by
 * either one works. The pages count the model once. Both are right, and a
 * reader who compares them deserves the reason.
 */
import type { Model } from '../pricing/types';

/** One sentence or two on the difference, or nothing when there is none.
 *  `file` is how the page names the price file at that point. */
export function secondNameNote(models: readonly Model[], file: string): string {
  const doubles = models.filter((model) => model.aliasOf !== undefined);
  if (doubles.length === 0) return '';
  const nameOf = (id: string): string => models.find((model) => model.id === id)?.displayName ?? id;
  const pairs = doubles.map((model) => `${model.id} is a second name for ${nameOf(model.aliasOf!)}`);
  const list = pairs.length === 1 ? pairs[0]! : `${pairs.slice(0, -1).join(', ')} and ${pairs.at(-1)!}`;
  const one = doubles.length === 1;
  return `${file} has ${doubles.length} more ${one ? 'row' : 'rows'}, because ${list}. We count ${one ? 'that model' : 'each of those models'} once.`;
}
