/**
 * What the published price history says about one model, and about the site as
 * a whole, shaped for the generated pages.
 *
 * The history (`/data/price-history.json`) has four kinds of row that move a
 * number: `listed` (the model arrived with this rate), `price` (the vendor's
 * rate changed), `correction` (PromptSpend's record was wrong; the vendor's
 * rate did not move) and `coverage` (we began or stopped recording a rate;
 * nobody's bill changed). A chart that drew all four as "price moves" would
 * overstate how often vendors reprice, which is the mistake the Atom feed was
 * rebuilt to avoid. So here a vendor repricing and a correction are kept apart,
 * and coverage rows never appear at all.
 *
 * Nothing here looks at the clock. The pages say "recorded since" and "no
 * change since", never "this many days ago", so a page's text only changes when
 * its data does.
 */
import type { HistoryRow, PriceHistory } from '../pricing/history';

export {
  hasChartableMove,
  modelHistory,
  type ChartRate,
  type ModelHistory,
  type RateChange,
  type StepPoint,
} from '../pricing/history';

export interface Repricing {
  date: string;
  modelId: string;
  modelName: string;
  field: string;
  from: number;
  to: number;
  unit: string;
}

/**
 * The vendor-side rate changes, newest first. Corrections are not here: they
 * are PromptSpend's own fixes, and listing them beside real repricings is what
 * the feed was rebuilt to stop doing. A change with no recorded earlier value
 * is not a change, so it is skipped.
 */
export function recentRepricings(history: PriceHistory, limit: number): Repricing[] {
  const moves: Repricing[] = [];
  for (const row of history.rows as readonly HistoryRow[]) {
    if (row.change !== 'price') continue;
    const from = numeric(row.old_value);
    const to = numeric(row.new_value);
    if (from === null || to === null || from === to) continue;
    moves.push({
      date: row.date,
      modelId: row.model_id,
      modelName: row.model_name,
      field: row.field,
      from,
      to,
      unit: row.unit,
    });
  }
  return moves.reverse().slice(0, limit);
}

export function correctionCount(history: PriceHistory): number {
  return history.rows.filter((row) => row.change === 'correction').length;
}

function numeric(raw: string): number | null {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}
