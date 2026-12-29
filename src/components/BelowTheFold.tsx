import { lazy, useState, type ComponentProps } from 'react';
import { LazyView } from './LazyView';

/**
 * The home page's supporting blocks, fetched alongside the prices instead of
 * inside the calculator's own code: nobody sees them before scrolling past it.
 *
 * The build's pre-drawn page already shows both, and the app replaces that page
 * in one frame. So the fetch starts at once, and when it has arrived by then,
 * as it nearly always has, they are drawn in that same frame rather than
 * dropping out and coming back under somebody who has scrolled.
 */
type Blocks = typeof import('./home-blocks');

let blocks: Blocks | undefined;
const loading = import('./home-blocks').then((module) => (blocks = module));
// Said by `LazyView` where it shows; unhandled anywhere else.
loading.catch(() => undefined);

const LazyBelow = lazy(async () => ({ default: (await loading).HomeBelow }));
const LazyGuides = lazy(async () => ({ default: (await loading).HomeGuides }));
const noop = () => undefined;

export function HomeBelow(props: ComponentProps<Blocks['HomeBelow']>) {
  // Settled once per visit to the view, so it never remounts part-way.
  const [Ready] = useState(() => blocks?.HomeBelow);
  if (Ready) return <Ready {...props} />;
  return (
    <LazyView onShown={noop}>
      <LazyBelow {...props} />
    </LazyView>
  );
}

export function HomeGuides(props: ComponentProps<Blocks['HomeGuides']>) {
  const [Ready] = useState(() => blocks?.HomeGuides);
  if (Ready) return <Ready {...props} />;
  return (
    <LazyView onShown={noop}>
      <LazyGuides {...props} />
    </LazyView>
  );
}
