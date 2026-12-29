/**
 * What the image and video sections share: the second sentence of a comparison's
 * verdict, and the estimator's model menus. Neither knows a price or a unit; a
 * section passes in its own.
 */
import { escapeHtml } from './render';

export interface AcrossOptions {
  names: readonly [string, string];
  /** Who the first sentence called cheaper: below 0 the first, above 0 the second, 0 neither. */
  lead: number;
  /** Every size or setting either model prices; undefined where one does not. */
  options: readonly { label: string; prices: readonly [number | undefined, number | undefined] }[];
  kind: readonly [singular: string, plural: string];
  format: (usd: number) => string;
}

function listed(items: readonly string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * Whether the answer holds at every size both models price, or flips at some.
 * The first sentence compares one size; a reader about to generate 4K images
 * needs to know if the other model wins there.
 */
export function acrossOptions({ names, lead, options, kind, format }: AcrossOptions): string {
  const shared = options.flatMap(({ label, prices: [a, b] }) =>
    a === undefined || b === undefined ? [] : [{ label, a, b, side: Math.sign(a - b) }],
  );
  if (shared.length === 0) return `They have no ${kind[0]} in common, so compare the full lists below.`;
  if (shared.length === 1) return `${shared[0]!.label} is the only ${kind[0]} both price.`;
  const flips = shared.filter((entry) => entry.side !== 0 && entry.side !== lead);
  if (flips.length > 0) {
    const first = flips[0]!;
    const winner = (entry: (typeof flips)[number]) => names[entry.side < 0 ? 0 : 1];
    const [low, high] = [Math.min(first.a, first.b), Math.max(first.a, first.b)];
    const rest = flips.slice(1).filter((entry) => winner(entry) === winner(first));
    return `At ${first.label} it is ${winner(first)} that costs less, ${format(low)} against ${format(high)}${
      rest.length > 0 ? `, and the same goes for ${listed(rest.map((entry) => entry.label))}` : ''
    }.`;
  }
  const labels = listed(shared.map((entry) => entry.label));
  if (lead === 0) return `They cost the same at every ${kind[0]} both price: ${labels}.`;
  const ties = shared.filter((entry) => entry.side === 0);
  if (ties.length > 0) return `At ${listed(ties.map((entry) => entry.label))} they cost the same.`;
  return `It is cheaper at every ${kind[0]} both price: ${labels}.`;
}

/**
 * The estimator's model menus. Only the first carries the full list; the
 * script copies it into the others (`src/chrome/model-menus.ts`). Four copies
 * were most of a comparison page's text, and the menus do nothing without the
 * script anyway, so each one starts with just the model it shows.
 */
export function modelMenus(
  prefix: 'ie' | 've',
  choices: readonly { id: string; label: string }[],
  slots: readonly string[],
): string {
  const option = ({ id, label }: { id: string; label: string }, chosen: string) =>
    `                <option value="${escapeHtml(id)}"${id === chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  return slots
    .map((chosen, i) => {
      const offered = i === 0 ? choices : choices.filter((choice) => choice.id === chosen);
      return `            <label class="${prefix}-field">
              <span>Model ${i + 1}</span>
              <select class="${prefix}-model" data-slot="${i}">
${[{ id: '', label: 'None' }, ...offered].map((choice) => option(choice, chosen)).join('\n')}
              </select>
            </label>`;
    })
    .join('\n');
}
