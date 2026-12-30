import { isAgentRun } from '@/lib/engine/cost';
import { LIMITS } from '@/lib/url/scenario';
import type { useEstimator } from '@/state/useEstimator';
import { NumberBox } from './NumberBox';
import { SliderField } from './SliderField';

/** Step 3: how often it runs, for how many people, and what they pay. */
export function TrafficAndRevenue({ estimator }: { estimator: ReturnType<typeof useEstimator> }) {
  const { scenario } = estimator;
  const agent = isAgentRun(scenario);
  return (
    <>
      <SliderField
        id="field-conv"
        label={agent ? 'Runs per day' : 'Conversations per day'}
        field="conversationsPerDay"
        estimator={estimator}
        range={agent ? [1, 5000] : [10, 100000]}
        step={agent ? 1 : 10}
        unit="a day"
        say={(amount) => `${amount} ${agent ? 'runs' : 'conversations'} a day`}
      />
      <div className="grid-2">
        <div className="field">
          <div className="field__label">
            <label htmlFor="field-users">Monthly active users</label>
          </div>
          <NumberBox
            id="field-users"
            wide
            value={scenario.monthlyActiveUsers}
            min={LIMITS.monthlyActiveUsers[0]}
            max={LIMITS.monthlyActiveUsers[1]}
            whole
            onChange={(value) => estimator.updateNumber('monthlyActiveUsers', value)}
          />
        </div>
        <div className="field">
          <div className="field__label">
            <label htmlFor="field-revenue">Revenue / user / mo ($)</label>
          </div>
          <NumberBox
            id="field-revenue"
            wide
            value={scenario.revenuePerUserPerMonth}
            min={LIMITS.revenuePerUserPerMonth[0]}
            max={LIMITS.revenuePerUserPerMonth[1]}
            step={0.5}
            onChange={(value) => estimator.updateNumber('revenuePerUserPerMonth', value)}
          />
        </div>
      </div>
      <button type="button" className="button step__reset" onClick={estimator.reset}>
        Reset everything
      </button>
    </>
  );
}
