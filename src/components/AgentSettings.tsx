import type { useEstimator } from '@/state/useEstimator';
import { NumberBox } from './NumberBox';
import { ToolCallFields } from './ToolCallFields';

/** What an agent run needs that a chat does not. Loaded with the switch. */
export default function AgentSettings({ estimator }: { estimator: ReturnType<typeof useEstimator> }) {
  const { scenario, updateNumber } = estimator;
  return (
    <>
      <div className="field">
        <div className="field__label">
          <label htmlFor="field-agent-retries">Steps repeated</label>
          <NumberBox
            id="field-agent-retries"
            value={Math.round(scenario.retryRate * 100)}
            min={0}
            max={100}
            whole
            unit="%"
            onChange={(value) => updateNumber('retryRate', value / 100)}
          />
        </div>
        <p className="field__note">A failed step is billed, and so is the one that replaces it.</p>
      </div>
      <div className="field">
        <div className="field__label">
          <label htmlFor="field-agent-success">Runs that finish the task</label>
          <NumberBox
            id="field-agent-success"
            value={Math.round(scenario.successRate * 100)}
            min={1}
            max={100}
            whole
            unit="%"
            onChange={(value) => updateNumber('successRate', value / 100)}
          />
        </div>
        <p className="field__note">
          You pay for the others too. The same figure is used for every model; yours will differ.
        </p>
      </div>
      <ToolCallFields estimator={estimator} per="run" />
    </>
  );
}
