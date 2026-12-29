import { useState } from 'react';
import { conversationCost, isAgentRun } from '@/lib/engine/cost';
import { formatMoney } from '@/lib/engine/format';
import { roundLimit, stopAfter } from '@/lib/engine/run-limit';
import type { useEstimator } from '@/state/useEstimator';

/** Bars that can each carry their number before the numbers run together. */
const NUMBERED = 20;

/**
 * Where an agent run's money goes: each step re-sends the ones before it, so
 * every step costs more than the last. The outlined bars are a run that keeps
 * going past its plan, which is what an unattended loop does.
 */
export default function RunBuildUp({ estimator }: { estimator: ReturnType<typeof useEstimator> }) {
  const { scenario, rows, tokensForModel } = estimator;
  const [picked, setPicked] = useState<string | null>(null);
  const row = rows.find(({ model }) => model.id === picked) ?? rows[0];
  if (!row || !isAgentRun(scenario)) return null;
  const { model } = row;

  const planned = scenario.turns;
  const stop = stopAfter(planned);
  const tokens = tokensForModel(model);
  const longer = conversationCost(
    model,
    {
      systemTokens: tokens.system,
      userTokens: tokens.user,
      outputTokens: tokens.output,
      followUpTokens: scenario.followUpTokens,
      turns: stop,
    },
    scenario,
  );
  const steps = longer.turnCosts;
  const highest = Math.max(...steps, Number.MIN_VALUE);
  const cost = (step: number) => steps[step - 1] ?? 0;
  const labeled = [...new Set([1, planned, stop])];
  const numbered = (step: number) => stop <= NUMBERED || labeled.includes(step);
  /** The steps whose number still fits on a phone. */
  const onPhone = (step: number) =>
    labeled.includes(step) || (step % 3 === 0 && !labeled.some((other) => Math.abs(other - step) === 1));
  const times = cost(1) > 0 ? cost(planned) / cost(1) : 1;
  const limit = roundLimit(longer.total);

  return (
    <section className="panel" aria-labelledby="buildup-title">
      <div className="panel__head">
        <h2 className="panel__title" id="buildup-title">
          Where the cost builds up
        </h2>
      </div>
      <div className="panel__body run-build-up">
        <div className="run-chart__pick">
          {rows.length > 1 ? (
            <>
              <label htmlFor="buildup-model">Cost of each step in one run on</label>
              <select id="buildup-model" value={model.id} onChange={(event) => setPicked(event.target.value)}>
                {rows.map((option) => (
                  <option key={option.model.id} value={option.model.id}>
                    {option.model.displayName}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <p>
              Cost of each step in one run on <b>{model.displayName}</b>
            </p>
          )}
        </div>
        <div
          className="run-chart"
          role="img"
          aria-label={`Step 1 costs ${formatMoney(cost(1))}, step ${planned} costs ${formatMoney(cost(planned))} and step ${stop} would cost ${formatMoney(cost(stop))}.`}
        >
          <div className="run-chart__bars">
            {steps.map((value, index) => {
              const step = index + 1;
              return (
                <div
                  key={step}
                  className={`run-chart__step${step > planned ? ' is-extra' : ''}${onPhone(step) ? '' : ' is-between'}`}
                >
                  <div className="run-chart__column">
                    {labeled.includes(step) && <span className="run-chart__cost">{formatMoney(value)}</span>}
                    <i style={{ height: `calc((100% - 26px) * ${(value / highest).toFixed(4)})` }} />
                  </div>
                  <span className="run-chart__number">{numbered(step) ? step : ''}</span>
                </div>
              );
            })}
          </div>
          <span className="run-chart__stop">Stop here</span>
          <div className="run-chart__key">
            <span style={{ flexGrow: planned }}>planned steps</span>
            {stop > planned && <span style={{ flexGrow: stop - planned }}>if it keeps going</span>}
          </div>
        </div>
        <p>
          {planned > 1 && (
            <>
              Step {planned} costs <b>{times.toFixed(1)}×</b> step 1.{' '}
            </>
          )}
          A run that reaches step {stop} costs <b>{formatMoney(longer.total)}</b>, against{' '}
          {formatMoney(row.breakdown.total)} as planned.
        </p>
        <p>
          <b>
            Suggested limits: {stop} steps or {formatMoney(limit)} a run.
          </b>
        </p>
        <p className="field__note">
          The suggested stop is half as many steps again as you planned. Set it in your agent&rsquo;s own code
          or settings; this page cannot stop a run.
        </p>
      </div>
    </section>
  );
}
