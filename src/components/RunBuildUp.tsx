import { useState } from 'react';
import { isAgentRun } from '@/lib/engine/cost';
import { formatMoney } from '@/lib/engine/format';
import { roundLimit, runBuildUp, stopAfter } from '@/lib/engine/run-limit';
import type { useEstimator } from '@/state/useEstimator';

/** Steps that can each have a bar of their own on a small phone. Past this the
 *  chart is one filled shape, which stays readable at any number of steps. */
const BARS = 24;
/** Bars that can each carry their number before the numbers run together. */
const NUMBERED = 20;

/**
 * Where an agent run's money goes: each step re-sends the ones before it, so
 * every step costs more than the last. The outlined part is a run that keeps
 * going past its plan, which is what an unattended loop does.
 */
export default function RunBuildUp({ estimator }: { estimator: ReturnType<typeof useEstimator> }) {
  const { scenario, rows, tokensForModel } = estimator;
  const [picked, setPicked] = useState<string | null>(null);
  const row = rows.find(({ model }) => model.id === picked) ?? rows[0];
  if (!row || !isAgentRun(scenario)) return null;
  const { model } = row;

  const tokens = tokensForModel(model);
  const { steps, planned, plannedCost, total, fits } = runBuildUp(
    model,
    {
      systemTokens: tokens.system,
      userTokens: tokens.user,
      outputTokens: tokens.output,
      followUpTokens: scenario.followUpTokens,
      turns: scenario.turns,
    },
    scenario,
  );
  const stop = steps.length;
  const cost = (step: number) => steps[step - 1] ?? 0;
  const times = cost(1) > 0 ? cost(planned) / cost(1) : 1;
  const finishes = planned <= fits;
  const repeated = Math.round(scenario.retryRate * 100);
  const cached = scenario.cacheReuse !== 'none' || scenario.cachedInputShare > 0;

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
          aria-label={`Step 1 costs ${formatMoney(cost(1))}, step ${planned} costs ${formatMoney(cost(planned))}${stop > planned ? ` and step ${stop} would cost ${formatMoney(cost(stop))}` : ''}.`}
        >
          {stop > BARS ? <Shape steps={steps} planned={planned} /> : <Bars steps={steps} planned={planned} />}
          {finishes && <span className="run-chart__stop">Stop here</span>}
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
          {stop > planned ? (
            <>
              A run that reaches step {stop} costs <b>{formatMoney(total)}</b>, against{' '}
              {formatMoney(plannedCost)} as planned.
            </>
          ) : (
            <>
              The run costs <b>{formatMoney(plannedCost)}</b>.
            </>
          )}
        </p>
        {finishes ? (
          <p>
            <b>
              Suggested limits for {model.displayName}: {stop} {stop === 1 ? 'step' : 'steps'} or{' '}
              {roundMoney(roundLimit(total))} a run.
            </b>
          </p>
        ) : (
          <p>
            <b>
              {model.displayName} has no room for step {fits + 1}, so this run could not finish.
            </b>
          </p>
        )}
        <p className="field__note">
          {finishes &&
            (stop < stopAfter(planned)
              ? `Step ${stop} is the last one ${model.displayName} has room for. `
              : 'The suggested stop is half as many steps again as you planned. ')}
          {finishes && <>Set it in your agent&rsquo;s own code or settings; this page cannot stop a run. </>}
          Assumes {cached ? 'the caching set in step 2' : 'no caching'}
          {repeated > 0 ? ` and ${repeated}% of steps repeated` : ' and no repeated steps'}.
          {row.breakdown.toolCost > 0 &&
            ' Paid tool calls are spread evenly over the steps, and a longer run goes on making them at the same rate.'}
        </p>
      </div>
    </section>
  );
}

/** A limit is a round figure: $0.35, not $0.350. */
const roundMoney = (dollars: number) => formatMoney(dollars).replace(/(\.\d\d)0$/, '$1');

interface ChartProps {
  steps: readonly number[];
  planned: number;
}

/** The steps the chart names. The planned one gives way when it is too near the
 *  last for both to fit. */
const named = (planned: number, stop: number): number[] => [
  ...new Set([1, ...((stop - planned) / stop >= 0.25 ? [planned] : []), stop]),
];

function Bars({ steps, planned }: ChartProps) {
  const stop = steps.length;
  const highest = Math.max(...steps, Number.MIN_VALUE);
  const labeled = named(planned, stop);
  /** The steps whose number still fits on a phone. */
  const onPhone = (step: number) =>
    labeled.includes(step) || (step % 3 === 0 && !labeled.some((other) => Math.abs(other - step) === 1));
  return (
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
            <span className="run-chart__number">
              {stop <= NUMBERED || labeled.includes(step) ? step : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Shape({ steps, planned }: ChartProps) {
  const stop = steps.length;
  const highest = Math.max(...steps, Number.MIN_VALUE);
  const height = (step: number) => ((steps[step - 1] ?? 0) / highest) * 100;
  /** One stair a step, from just after `from` to `to`. */
  const stairs = (from: number, to: number) =>
    [
      `${from},100`,
      ...steps.slice(from, to).flatMap((_, index) => {
        const step = from + index + 1;
        const top = (100 - height(step)).toFixed(2);
        return [`${step - 1},${top}`, `${step},${top}`];
      }),
      `${to},100`,
    ].join(' ');
  // Step 1's figure sits clear of the stairs it is wider than.
  const clear = Math.ceil(stop * 0.35);
  return (
    <>
      <div className="run-chart__shape">
        <svg viewBox={`0 0 ${stop} 100`} preserveAspectRatio="none" aria-hidden="true">
          <polygon className="run-chart__planned" points={stairs(0, planned)} />
          {stop > planned && <polygon className="run-chart__extra" points={stairs(planned, stop)} />}
        </svg>
        {named(planned, stop).map((step) => (
          <span
            key={step}
            className="run-chart__cost"
            style={{
              bottom: `${height(step === 1 ? clear : step)}%`,
              ...(step === 1 ? { left: 0 } : { right: `${(1 - step / stop) * 100}%` }),
            }}
          >
            {formatMoney(steps[step - 1] ?? 0)}
          </span>
        ))}
      </div>
      <div className="run-chart__axis">
        {named(planned, stop).map((step) => (
          <span
            key={step}
            className="run-chart__number"
            style={step === 1 ? { left: 0 } : { right: `${(1 - step / stop) * 100}%` }}
          >
            {step}
          </span>
        ))}
      </div>
    </>
  );
}
