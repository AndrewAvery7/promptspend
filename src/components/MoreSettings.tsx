import type { useEstimator } from '@/state/useEstimator';
import { LIMITS } from '@/lib/url/scenario';
import { NumberBox } from './NumberBox';

/**
 * The settings behind "Assuming …": retries, working days, how long an answer
 * can wait, and the rest. Loaded when somebody opens them.
 */
export default function MoreSettings({ estimator }: { estimator: ReturnType<typeof useEstimator> }) {
  const { scenario, models, update, updateNumber } = estimator;
  const byTheClock = models.filter((model) =>
    model.pricing.rateOptions?.some((option) => option.label === 'Off-peak'),
  );
  const caching = scenario.cacheReuse !== 'none' || scenario.cachedInputShare > 0;
  const wait = scenario.useBatchApi ? '24' : String(scenario.backgroundHours);

  return (
    <>
      <div className="grid-2">
        <div className="field">
          <div className="field__label">
            <label htmlFor="field-retries">Requests sent again</label>
          </div>
          <NumberBox
            id="field-retries"
            wide
            value={Math.round(scenario.retryRate * 100)}
            min={0}
            max={100}
            whole
            unit="%"
            onChange={(value) => updateNumber('retryRate', value / 100)}
          />
        </div>
        <div className="field">
          <div className="field__label">
            <label htmlFor="field-days">Days used in a month</label>
          </div>
          <NumberBox
            id="field-days"
            wide
            value={scenario.daysPerMonth}
            min={LIMITS.daysPerMonth[0]}
            max={LIMITS.daysPerMonth[1]}
            whole
            onChange={(value) => updateNumber('daysPerMonth', value)}
          />
        </div>
      </div>
      <p className="field__note">A failed request is billed, and so is the one that replaces it.</p>

      <div className="field">
        <div className="field__label">
          <label htmlFor="field-wait">How soon do you need each answer?</label>
        </div>
        <select
          id="field-wait"
          className="select"
          value={wait}
          onChange={(event) => {
            const hours = Number(event.target.value);
            update('useBatchApi', hours === 24);
            update('backgroundHours', hours === 24 ? 0 : hours);
          }}
        >
          <option value="0">Right away</option>
          <option value="2">Within 2 hours (background)</option>
          <option value="8">Within 8 hours (background)</option>
          <option value="24">Within 24 hours (batch)</option>
        </select>
        <p className="field__note">
          Many vendors sell batch at about half price. OpenAI also sells background answers on its newest
          models. A model with no such price keeps its full rates.
        </p>
      </div>

      {(byTheClock.length > 0 || scenario.offPeakShare > 0) && (
        <div className="field">
          <div className="field__label">
            <label htmlFor="field-off-peak">Work done off-peak</label>
            <NumberBox
              id="field-off-peak-exact"
              label="Work done off-peak, exact percent"
              value={Math.round(scenario.offPeakShare * 100)}
              min={0}
              max={100}
              step={5}
              whole
              unit="%"
              onChange={(value) => updateNumber('offPeakShare', value / 100)}
            />
          </div>
          <input
            id="field-off-peak"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(scenario.offPeakShare * 100)}
            aria-valuetext={`${Math.round(scenario.offPeakShare * 100)} percent`}
            onChange={(event) => updateNumber('offPeakShare', Number(event.target.value) / 100)}
          />
          <p className="field__note">
            DeepSeek halves its prices outside 01:00–04:00 and 06:00–10:00 UTC on weekdays. Traffic spread
            evenly through the week is about 79% off-peak.
          </p>
        </div>
      )}

      {caching && (
        <div className="check-row">
          <input
            id="cache-long"
            type="checkbox"
            checked={scenario.longCache}
            onChange={(event) => update('longCache', event.target.checked)}
          />
          <div>
            <label htmlFor="cache-long">Keep the cache for hours, not minutes</label>
            <p className="field__note">
              One hour on Claude, 12 hours on GPT-5.6 and later. Saving to it costs more. Other models do not
              change.
            </p>
          </div>
        </div>
      )}

      <div className="field">
        <div className="field__label">
          <label htmlFor="field-reasoning">Reasoning-token multiplier</label>
          <NumberBox
            id="field-reasoning-exact"
            label="Reasoning-token multiplier, exact number"
            value={scenario.reasoningMultiplier}
            min={LIMITS.reasoningMultiplier[0]}
            max={LIMITS.reasoningMultiplier[1]}
            step={0.5}
            unit="×"
            onChange={(value) => updateNumber('reasoningMultiplier', value)}
          />
        </div>
        <input
          id="field-reasoning"
          type="range"
          min={1}
          max={5}
          step={0.5}
          value={scenario.reasoningMultiplier}
          aria-valuetext={`${scenario.reasoningMultiplier} times`}
          onChange={(event) => updateNumber('reasoningMultiplier', Number(event.target.value))}
        />
        <p className="field__note">
          Thinking models bill hidden reasoning as output. Raise this to model that.
        </p>
      </div>
      <p className="field__note">
        Long-prompt prices need no setting: they apply to any request over the limit.
      </p>
    </>
  );
}
