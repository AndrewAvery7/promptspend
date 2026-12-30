import type { ReactNode } from 'react';
import type { useEstimator } from '@/state/useEstimator';
import { NumberBox } from './NumberBox';
import { SliderField } from './SliderField';
import { ToolCallFields } from './ToolCallFields';

/** What an agent run needs that a chat does not. Loaded with the switch. */
export default function AgentSettings({
  estimator,
  children,
}: {
  estimator: ReturnType<typeof useEstimator>;
  /** The size of what each step writes, which belongs between the two. */
  children: ReactNode;
}) {
  const { scenario, updateNumber } = estimator;
  return (
    <>
      <SliderField
        id="field-turns"
        label="Steps per run"
        field="turns"
        estimator={estimator}
        range={[1, 50]}
        unit="steps"
        say={(amount) => `${amount} steps`}
        note="One step is one model call. Every step re-sends all the steps before it."
      />
      <SliderField
        id="field-tool-result"
        label="What each step brings back"
        field="followUpTokens"
        estimator={estimator}
        range={[0, 16000]}
        step={100}
        unit="tokens"
        say={(amount) => `${amount} tokens`}
        note="The tool’s result: search results, file contents, API replies."
      />
      {children}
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
        <p className="field__note">
          Counts a step that ran, gave a bad result and was run again: you pay for both. A request that ends
          in an error is often free.
        </p>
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
