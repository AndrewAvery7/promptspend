import { costPerSuccess, type ComparisonRow } from '@/lib/engine/cost';
import type { Catalog } from '@/lib/pricing/catalog';
import { formatDay, formatMoney, formatPercent, renderEmphasis } from '@/lib/engine/format';
import type { Insight } from '@/lib/engine/insights';
import { PromoTag, Rate } from './PromoRate';

interface CostCardsProps {
  rows: ComparisonRow[];
  catalog: Catalog;
  cacheEnabled: boolean;
  conversationsPerMonth: number;
  /** For an agent run, the share of runs that finish the task. */
  successRate?: number | undefined;
  /** The date the printed rates are in force on — see `useAsOf`. */
  asOf: Date;
}

/** Every selected model, side by side, cheapest first. */
export function CostCards({
  rows,
  catalog,
  cacheEnabled,
  conversationsPerMonth,
  successRate,
  asOf,
}: CostCardsProps) {
  if (rows.length === 0) {
    return (
      <div className="panel__body">
        <p className="subhead">Select at least one model to see what it would cost.</p>
      </div>
    );
  }

  return (
    <div className="card-grid">
      {rows.map((row) => {
        const { breakdown, scaled, model } = row;
        // The bar is drawn from the charges that make up the total, so its
        // parts always add up to the headline. Output used to take whatever
        // input did not, which silently folded cache-write charges into it.
        const charged = breakdown.total;
        const share = (part: number, fallback: number) => (charged > 0 ? (part / charged) * 100 : fallback);
        const inputShare = share(breakdown.inputCost, 50);
        const writeShare = share(breakdown.cacheWriteCost, 0);
        const outputShare = share(breakdown.outputCost, 50);
        const toolShare = share(breakdown.toolCost, 0);
        return (
          <article
            key={model.id}
            aria-labelledby={`cost-${model.id}`}
            className={`cost-card${row.isCheapest && rows.length > 1 ? ' cost-card--cheapest' : ''}${
              row.isCheapest && !row.isCheapestOverYear ? ' cost-card--today' : ''
            }`}
          >
            {/* Both verdicts sit in the same corner. They are the same kind of
                fact — how this card compares with the cheapest — so having one
                float top-right and the other sit inline next to the name made
                a row of cards read as two different layouts. */}
            {row.isCheapest ? (
              rows.length > 1 && (
                // "Today" when another model costs less over the year: this
                // one's price is a promotion that ends first.
                <span className="badge badge--cheapest cost-card__flag">
                  {row.isCheapestOverYear ? 'CHEAPEST' : 'CHEAPEST TODAY'}
                </span>
              )
            ) : (
              <div className="cost-card__delta">
                <span className="visually-hidden">Extra spend versus the cheapest option: </span>+
                {formatMoney(row.deltaPerMonth)}/mo
              </div>
            )}
            <div className="cost-card__head">
              <h3 className="cost-card__name" id={`cost-${model.id}`}>
                {model.displayName}
              </h3>
            </div>
            {/* The rates the card's total was actually computed at. This line
                used to print the standard rates and append "intro pricing" —
                a label that outlived the promotion, beside numbers that never
                reflected it. */}
            <div className="cost-card__provider">
              {catalog.providerName(model)} · <Rate model={model} field="input" asOf={asOf} suffix="/M" /> in
              · <Rate model={model} field="output" asOf={asOf} suffix="/M" /> out
            </div>

            <div className="cost-card__total mono">
              {formatMoney(scaled.perMonth)}
              <small>/mo</small>
            </div>
            {row.yearAhead.promo && (
              <p className="cost-card__promo">
                <PromoTag />
                <span>
                  Promotional price until {formatDay(row.yearAhead.promo.until)}; then{' '}
                  {formatMoney(row.yearAhead.promo.perMonthAfter)}/mo
                </span>
              </p>
            )}
            <div className="cost-card__sub">
              {successRate === undefined ? (
                <div>{formatMoney(scaled.perConversation)}/conversation</div>
              ) : (
                <div>
                  <b>{formatMoney(scaled.perConversation)}</b>/run ·{' '}
                  <b>{formatMoney(costPerSuccess(scaled.perConversation, successRate) ?? 0)}</b>/finished task
                </div>
              )}
              {/* Not twelve times this month: a promotion is counted only
                  until it ends, and the standard price after it. */}
              <div>
                <b>{formatMoney(scaled.perYear)}</b> over the next 12 months
              </div>
            </div>

            <div
              className="split-bar"
              role="img"
              aria-label={`Input ${Math.round(inputShare)} percent, ${
                writeShare > 0 ? `cache writes ${Math.round(writeShare)} percent, ` : ''
              }output ${Math.round(outputShare)} percent${
                toolShare > 0 ? `, paid tools ${Math.round(toolShare)} percent` : ''
              } of cost`}
            >
              <div className="split-bar__in" style={{ width: `${inputShare}%` }} />
              {writeShare > 0 && <div className="split-bar__write" style={{ width: `${writeShare}%` }} />}
              <div className="split-bar__out" style={{ width: `${outputShare}%` }} />
              {toolShare > 0 && <div className="split-bar__tools" style={{ width: `${toolShare}%` }} />}
            </div>
            <div className="cost-card__legend">
              <span>
                <i className="split-bar__in" />
                Input {formatMoney(breakdown.inputCost * conversationsPerMonth)}
              </span>
              {breakdown.cacheWriteCost > 0 && (
                <span>
                  <i className="split-bar__write" />
                  Cache writes {formatMoney(breakdown.cacheWriteCost * conversationsPerMonth)}
                </span>
              )}
              <span>
                <i className="split-bar__out" />
                Output {formatMoney(breakdown.outputCost * conversationsPerMonth)}
              </span>
              {toolShare > 0 && (
                <span>
                  <i className="split-bar__tools" />
                  Paid tools {formatMoney(breakdown.toolCost * conversationsPerMonth)}
                </span>
              )}
              {breakdown.longContextTurns > 0 && (
                <span className="value--cost">
                  Long-context rates on {breakdown.longContextTurns}{' '}
                  {successRate === undefined ? 'turn' : 'step'}
                  {breakdown.longContextTurns === 1 ? '' : 's'}
                </span>
              )}
            </div>
            {cacheEnabled && breakdown.cacheSavings !== 0 && (
              // Net of cache writes. Showing the read saving alone would report
              // a discount the invoice does not contain. It is a comparison with
              // an uncached bill, not a line of this one, so it is left out of
              // the bar and says what it is.
              <p className={`cost-card__cache ${breakdown.cacheSavings > 0 ? 'value--save' : 'value--cost'}`}>
                Caching {breakdown.cacheSavings > 0 ? 'saves you' : 'adds'}{' '}
                {formatMoney(Math.abs(breakdown.cacheSavings) * conversationsPerMonth)} a month, from{' '}
                {formatMoney((breakdown.total + breakdown.cacheSavings) * conversationsPerMonth)} without it
              </p>
            )}

            <div className="cost-card__foot">
              <span>
                Per user <b>{formatMoney(scaled.costPerUser)}</b>
              </span>
              <span>
                Margin{' '}
                {/* Green is for savings and the cheapest; a margin is only colored when it is a loss. */}
                <b className={scaled.margin !== null && scaled.margin < 0 ? 'value--cost' : undefined}>
                  {scaled.margin !== null ? formatPercent(scaled.margin) : '—'}
                </b>
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** "Why these numbers" — live diagnosis of the current scenario. */
export function InsightList({ insights }: { insights: Insight[] }) {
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
export function AssumptionList({ rows, scope }: { rows: ComparisonRow[]; scope?: string }) {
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
export function WarningList({ rows }: { rows: ComparisonRow[] }) {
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
