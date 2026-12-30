import { lazy, useState } from 'react';
import { isAgentRun } from '@/lib/engine/cost';
import { reusesHistory, reusesPrompt } from '@/lib/pricing/caching';
import type { Scenario } from '@/lib/url/scenario';
import type { useEstimator } from '@/state/useEstimator';
import { LazyView } from './LazyView';
import { activeStarter } from './StarterPicker';

type Estimator = ReturnType<typeof useEstimator>;

/** The foot of step 2: the two caching questions, and what else the bill assumes. */
export function CachingAndAssumptions({ estimator }: { estimator: Estimator }) {
  return (
    <>
      <CachingQuestions
        scenario={estimator.scenario}
        rows={estimator.rows}
        onAnswer={estimator.answerCaching}
      />
      <Assumptions estimator={estimator} />
    </>
  );
}

/**
 * Caching is off by default and asked about here, in plain sight. A discount
 * the visitor never agreed to does not belong in the first number they see.
 */
function CachingQuestions({
  scenario,
  rows,
  onAnswer,
}: {
  scenario: Scenario;
  rows: Estimator['rows'];
  onAnswer: Estimator['answerCaching'];
}) {
  const oneTurn = scenario.turns === 1;
  const agent = isAgentRun(scenario);
  const typed = scenario.cachedInputShare > 0;
  const reads = rows.map(({ breakdown }) =>
    Math.round((breakdown.cachedTokens / Math.max(1, breakdown.inputTokens)) * 100),
  );
  const [least, most] = [Math.min(...reads), Math.max(...reads)];
  return (
    <fieldset className="check-row--prominent questions">
      <legend>Prompt caching</legend>
      <div className="check-row">
        <input
          id="cache-history"
          type="checkbox"
          checked={reusesHistory(scenario.cacheReuse)}
          onChange={(event) => onAnswer('history', event.target.checked)}
        />
        <div>
          <label htmlFor="cache-history">
            {agent ? 'Reuse the run so far?' : 'Reuse the conversation so far?'}
          </label>
          <p className="field__note">
            {oneTurn
              ? `One ${agent ? 'step' : 'turn'} has nothing to reuse yet.`
              : `Each ${agent ? 'step' : 'turn'} reads the earlier ones at the lower cached price. A developer may have to turn this on.`}
          </p>
        </div>
      </div>
      <div className="check-row">
        <input
          id="cache-prompt"
          type="checkbox"
          checked={reusesPrompt(scenario.cacheReuse)}
          onChange={(event) => onAnswer('prompt', event.target.checked)}
        />
        <div>
          <label htmlFor="cache-prompt">
            {agent
              ? 'Are the instructions and tools shared across runs?'
              : 'Is the system prompt shared across conversations?'}
          </label>
          <p className="field__note">
            {agent ? 'Then they are' : 'Then it is'} already cached when a new one starts, if one starts every
            few minutes.
          </p>
        </div>
      </div>
      {typed && (
        <p className="field__note">
          This link assumes {Math.round(scenario.cachedInputShare * 100)}% of input comes from the cache.
          Answer either question to work it out instead.
        </p>
      )}
      {scenario.cacheReuse !== 'none' && rows.length > 0 && (
        <p className="field__note" aria-live="polite">
          {least === most ? `${most}%` : `${least}% to ${most}%`} of input comes from the cache
          {least === most ? '.' : ', depending on the model.'}
          {reusesPrompt(scenario.cacheReuse) &&
            scenario.conversationsPerDay < STEADY_PER_DAY &&
            ' With this little traffic the shared prompt often expires in between, so expect to pay more.'}
        </p>
      )}
    </fieldset>
  );
}

/** One conversation every five minutes, the shortest time a vendor keeps a cache. */
const STEADY_PER_DAY = 288;

/** What else the bill assumes, always in view; its controls load when opened. */
function Assumptions({ estimator }: { estimator: Estimator }) {
  const [opened, setOpened] = useState(false);
  const { scenario } = estimator;
  const agent = isAgentRun(scenario);
  const starter = activeStarter(scenario);
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const parts = [
    scenario.retryRate > 0
      ? `${percent(scenario.retryRate)} of ${agent ? 'steps repeated' : 'requests repeated'}`
      : agent
        ? 'no repeated steps'
        : 'no repeated requests',
    `${scenario.daysPerMonth} days a month`,
    scenario.useBatchApi
      ? 'batch prices'
      : scenario.backgroundHours > 0
        ? `answers within ${scenario.backgroundHours} hours`
        : 'answers right away',
    ...(scenario.paidToolCalls > 0 ? [`${scenario.paidToolCalls} paid tool calls`] : []),
    ...(scenario.offPeakShare > 0 ? [`${percent(scenario.offPeakShare)} off-peak`] : []),
    ...(scenario.longCache ? ['long cache'] : []),
    ...(scenario.reasoningMultiplier > 1 ? [`${scenario.reasoningMultiplier}× output for thinking`] : []),
  ];
  return (
    <details className="advanced" onToggle={(event) => event.currentTarget.open && setOpened(true)}>
      <summary>
        <span>
          Assuming {parts.join(' · ')} <u>Change</u>
        </span>
      </summary>
      {starter && (
        <p className="field__note">Our assumptions for this example, not measurements. {starter.why}</p>
      )}
      {opened && (
        <LazyView onShown={noop}>
          <MoreSettings estimator={estimator} />
        </LazyView>
      )}
    </details>
  );
}

const MoreSettings = lazy(() => import('./MoreSettings'));
const noop = () => undefined;
