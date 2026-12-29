import { useMemo } from 'react';
import { PRICING_SCOPE, PRICING_SCOPE_WITH_TOOLS } from '@/config';
import type { ComparisonRow } from '@/lib/engine/cost';
import { renderEmphasis } from '@/lib/engine/format';
import { buildInsights, type Insight } from '@/lib/engine/insights';
import type { Scenario } from '@/lib/url/scenario';
import { HelpTip } from './Disclosure';

/** "Why these numbers": what is wrong with the scenario, what drives the bill, what it assumes. */
export function ResultNotes({ rows, scenario }: { rows: ComparisonRow[]; scenario: Scenario }) {
  const insights = useMemo(
    () => buildInsights(rows, scenario, scenario.revenuePerUserPerMonth),
    [rows, scenario],
  );
  return (
    <section className="panel" aria-labelledby="insights-title">
      <div className="panel__head">
        <h2 className="panel__title" id="insights-title">
          Why these numbers
          <HelpTip label="Why these numbers">
            Live diagnosis of your scenario — which dial is actually driving the bill.
          </HelpTip>
        </h2>
      </div>
      <WarningList rows={rows} />
      <InsightList insights={insights} />
      <AssumptionList
        rows={rows}
        scope={scenario.paidToolCalls > 0 ? PRICING_SCOPE_WITH_TOOLS : PRICING_SCOPE}
      />
    </section>
  );
}

/** Live diagnosis of the current scenario. */
function InsightList({ insights }: { insights: Insight[] }) {
  if (insights.length === 0) return null;
  return (
    <div className="panel__body">
      {insights.map((insight) => (
        <div className="insight-row" key={insight.id}>
          <span className="insight-row__marker" aria-hidden="true">
            ▸
          </span>
          <span>
            {renderEmphasis(insight.text).map((part, index) =>
              part.emphasis === 'strong' ? (
                <b key={index}>{part.text}</b>
              ) : part.emphasis === 'em' ? (
                <em key={index}>{part.text}</em>
              ) : (
                <span key={index}>{part.text}</span>
              ),
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Every assumption baked into the numbers, listed where it cannot be missed. */
function AssumptionList({ rows, scope }: { rows: ComparisonRow[]; scope?: string }) {
  const assumptions = [...new Set(rows.flatMap((row) => row.breakdown.assumptions))];
  if (assumptions.length === 0 && !scope) return null;
  return (
    <div className="panel__body assumption-list">
      <strong>Assumptions in these numbers</strong>
      <ul>
        {assumptions.map((assumption) => (
          <li key={assumption}>{assumption}</li>
        ))}
        {/* The edge of the model, stated in the same place as the assumptions
            inside it. "What this does not cover" is part of what a number
            means. */}
        {scope && <li className="assumption-list__scope">{scope}</li>}
      </ul>
    </div>
  );
}

/**
 * Warnings are not assumptions. An assumption is a choice the estimate made; a
 * warning is a sign the scenario itself could not happen — a request past the
 * context window, a response past the output ceiling. Those need to interrupt,
 * not sit in a list.
 */
function WarningList({ rows }: { rows: ComparisonRow[] }) {
  const warnings = [...new Set(rows.flatMap((row) => row.breakdown.warnings))];
  // A charge the estimate leaves out is not a sign the scenario is broken, so it
  // gets its own heading, and no alert role to interrupt a screen reader.
  const notIncluded = [...new Set(rows.flatMap((row) => row.breakdown.notIncluded))];
  return (
    <>
      {warnings.length > 0 && (
        <div className="panel__body warning-list" role="alert">
          <strong>This scenario would not run as described</strong>
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      {notIncluded.length > 0 && (
        <div className="panel__body warning-list warning-list--note">
          <strong>Not included in this estimate</strong>
          <ul>
            {notIncluded.map((cost) => (
              <li key={cost}>{cost}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
