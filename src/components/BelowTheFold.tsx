import { lazy, useState, type ComponentType } from 'react';
import { LazyView } from './LazyView';

/**
 * Parts of the calculator nobody sees in the first screen: the foot of step 2, the
 * notes under the bill, the phone's cost bar and the model filters. They are fetched alongside
 * the prices instead of inside the calculator's own code. The fetch starts at
 * once, and when it has arrived by the time the prices have, as it nearly always
 * has, they are drawn in that same frame rather than moving the page later.
 */
type Blocks = typeof import('./result-blocks');

let blocks: Blocks | undefined;
const loading = import('./result-blocks').then((module) => (blocks = module));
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

export const ResultNotes = fetched((from) => from.ResultNotes);
export const SavingsCallout = fetched((from) => from.SavingsCallout);
export const ModelFilters = fetched((from) => from.ModelFilters);
export const MobileCostBar = fetched((from) => from.MobileCostBar);
export const CachingAndAssumptions = fetched((from) => from.CachingAndAssumptions);
export const TrafficAndRevenue = fetched((from) => from.TrafficAndRevenue);
export const WaysToFillIn = fetched((from) => from.WaysToFillIn);
