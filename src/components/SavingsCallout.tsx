import { yearVerdict, type ComparisonRow } from '@/lib/engine/cost';
import { formatDay, formatGap } from '@/lib/engine/format';

/**
 * What switching is worth, over the next twelve months.
 *
 * Both figures come from `yearAhead`, so a promotion counts only until it
 * ends. Twelve times this month's gap once told readers to switch to a model
 * whose price was due to double four days later.
 */
export function SavingsCallout({ rows, agent }: { rows: readonly ComparisonRow[]; agent?: boolean }) {
  const verdict = yearVerdict(rows);
  if (!verdict) return null;
  const { winner, cheapestOnlyToday } = verdict;

  if (cheapestOnlyToday) {
    return (
      <div className="callout callout--warn">
        <Glyph color="var(--warn)" path="M12 3 2 20h20L12 3zM12 10v4M12 17h.01" />
        <span>
          <b>{cheapestOnlyToday.model.displayName}</b> is cheaper only until its promotion ends on{' '}
          {formatDay(cheapestOnlyToday.yearAhead.promo?.until ?? '')}. Over the next 12 months,{' '}
          <b>{winner.model.displayName}</b> costs{' '}
          <b>{formatGap(cheapestOnlyToday.yearAhead.total, winner.yearAhead.total)} less</b> for this
          workload.
        </span>
      </div>
    );
  }

  const priciest = rows.reduce((worst, row) => (row.yearAhead.total > worst.yearAhead.total ? row : worst));
  if (priciest.yearAhead.total <= winner.yearAhead.total) return null;
  return (
    <div className="callout">
      <Glyph color="var(--save)" path="M12 22V2M7 7l5-5 5 5" />
      <span>
        Switching this {agent ? 'agent' : 'workload'} from <b>{priciest.model.displayName}</b> to{' '}
        <b>{winner.model.displayName}</b> saves{' '}
        <b>{formatGap(priciest.yearAhead.total, winner.yearAhead.total)} over the next 12 months</b>.{' '}
        {agent
          ? 'Check first that it finishes as many tasks.'
          : 'Testing whether the cheaper model clears your quality bar costs pennies.'}
      </span>
    </div>
  );
}

function Glyph({ color, path }: { color: string; path: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}
