import { lazy, useState, type ComponentType } from 'react';
import { LazyView } from './LazyView';

/**
 * The home page's supporting blocks and the notes under the bill, fetched alongside the prices instead of
 * inside the calculator's own code: nobody sees them before scrolling past it.
 *
 * The build's pre-drawn page already shows them, and the app replaces that page
 * in one frame. So the fetch starts at once, and when it has arrived by then,
 * as it nearly always has, they are drawn in that same frame rather than
 * dropping out and coming back under somebody who has scrolled.
 */
type Blocks = typeof import('./home-blocks');

let blocks: Blocks | undefined;
const loading = import('./home-blocks').then((module) => (blocks = module));
// Said by `LazyView` where it shows; unhandled anywhere else.
loading.catch(() => undefined);

const noop = () => undefined;

function fetched<Props extends object>(pick: (from: Blocks) => ComponentType<Props>) {
  const Late = lazy(async () => ({ default: pick(await loading) })) as unknown as ComponentType<Props>;
  return function Block(props: Props) {
    // Settled once per visit to the view, so it never remounts part-way.
    const [Ready] = useState(() => blocks && pick(blocks));
    if (Ready) return <Ready {...props} />;
    return (
      <LazyView onShown={noop}>
        <Late {...props} />
      </LazyView>
    );
  };
}

export const HomeBelow = fetched((from) => from.HomeBelow);
export const HomeGuides = fetched((from) => from.HomeGuides);
export const ResultNotes = fetched((from) => from.ResultNotes);
export const SavingsCallout = fetched((from) => from.SavingsCallout);
