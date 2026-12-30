import { fireEvent, render } from '@testing-library/react-native';
import type { ComponentProps, ReactElement } from 'react';
import { Alert } from 'react-native';
import type { Model } from '@promptspend/core';

import { SensitivityLab } from '@/components/SensitivityLab';
import { NumericField } from '@/components/NumericField';
import { NumericDraftScopeProvider } from '@/components/NumericDraftScope';
import { createDefaultPromptInputs, type PromptInputState } from '@/lib/promptInput';
import { DEFAULT_WORKLOAD, type WorkloadState } from '@/state/useLaunchState';
import type { PricedScenario } from '@/state/useScenarioPricing';
import { MobileThemeProvider } from '@/theme/useMobileTheme';

const model: Model = {
  capabilities: { reasoning: false, vision: false },
  contextWindow: 128000,
  displayName: 'Test model',
  id: 'test-model',
  pricing: { input: 2, output: 10 },
  provenance: { lastVerified: '2026-08-31', source: 'vendor' },
  providerId: 'test',
  status: 'current',
  tokenizer: { charsPerToken: 4, cjkCharsPerToken: 1.5, kind: 'approx' },
};

type LabProps = ComponentProps<typeof SensitivityLab>;
const workload = { ...DEFAULT_WORKLOAD, conversationsPerDay: 1000, turns: 4, outputTokens: 1000 };
const scenarioOf = (changed: WorkloadState): PricedScenario => ({
  batchEnabled: false,
  cacheEnabled: false,
  cacheSharePercent: 0,
  reasoningMultiplier: 1,
  workload: changed,
});
const baseProps: LabProps = {
  asOf: new Date('2026-08-31T12:00:00Z'),
  model,
  onApply: () => undefined,
  promptInputs: createDefaultPromptInputs(),
  scenario: scenarioOf(workload),
};

function Lab({ props }: { props: LabProps }) {
  return (
    <MobileThemeProvider>
      <NumericDraftScopeProvider active>
        <SensitivityLab {...props} />
      </NumericDraftScopeProvider>
    </MobileThemeProvider>
  );
}

/** It starts folded: open it the way a person does. */
async function openLab(element: ReactElement) {
  const screen = await render(element);
  await fireEvent.press(screen.getByTestId('sensitivity-lab'));
  return screen;
}

describe('Sensitivity preview editing', () => {
  test('retains manually edited traffic when pasted response changes, while untouched turns follow baseline', async () => {
    const promptInputs: PromptInputState = {
      ...createDefaultPromptInputs(),
      output: { mode: 'text', text: 'abcd'.repeat(10) },
    };
    const props = { ...baseProps, promptInputs };
    const screen = await openLab(<Lab props={props} />);
    const traffic = screen.getByLabelText('New conversations per day');
    await fireEvent(traffic, 'focus');
    await fireEvent.changeText(traffic, '2400');
    expect(screen.getByText(/^Answers stay at 10 tokens/)).toBeTruthy();

    await screen.rerender(
      <Lab
        props={{
          ...props,
          promptInputs: { ...promptInputs, output: { mode: 'text', text: 'abcd'.repeat(25) } },
          scenario: scenarioOf({ ...workload, conversationsPerDay: 1200, turns: 7 }),
        }}
      />,
    );

    expect(screen.getByLabelText('New conversations per day').props.value).toBe('2400');
    expect(screen.getByLabelText('New turns').props.value).toBe('7');
    expect(screen.getByText(/^Answers stay at 25 tokens/)).toBeTruthy();
    expect(screen.queryByLabelText('New answer length')).toBeNull();
  });

  test('untouched traffic follows the new baseline and manually edited numeric output stays independent', async () => {
    const screen = await openLab(<Lab props={baseProps} />);
    const output = screen.getByLabelText('New answer length');
    await fireEvent(output, 'focus');
    await fireEvent.changeText(output, '1500');

    await screen.rerender(
      <Lab
        props={{
          ...baseProps,
          scenario: scenarioOf({ ...workload, conversationsPerDay: 1700, outputTokens: 1100 }),
        }}
      />,
    );

    expect(screen.getByLabelText('New conversations per day').props.value).toBe('1,700');
    expect(screen.getByLabelText('New answer length').props.value).toBe('1500');
  });

  test('Use these numbers rejects an invalid preview and uses the latest valid edit without blur', async () => {
    const applied = jest.fn();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    try {
      const screen = await openLab(<Lab props={{ ...baseProps, onApply: applied }} />);
      const traffic = screen.getByLabelText('New conversations per day');
      await fireEvent(traffic, 'focus');
      await fireEvent.changeText(traffic, '2500');
      await fireEvent.changeText(traffic, '');
      await fireEvent.press(screen.getByText('Use these numbers'));
      expect(applied).not.toHaveBeenCalled();
      expect(alert).toHaveBeenCalledWith(
        'Check these numbers',
        'Finish entering new conversations per day before continuing.',
      );

      await fireEvent.changeText(traffic, '2600');
      await fireEvent.press(screen.getByText('Use these numbers'));
      expect(applied).toHaveBeenCalledWith({ conversationsPerDay: 2600, outputTokens: 1000, turns: 4 });
    } finally {
      alert.mockRestore();
    }
  });

  test('Start over clears incomplete text even if the underlying preview value never changed', async () => {
    const screen = await openLab(<Lab props={baseProps} />);
    const traffic = screen.getByLabelText('New conversations per day');
    await fireEvent(traffic, 'focus');
    await fireEvent.changeText(traffic, '');
    await fireEvent(traffic, 'blur');
    await fireEvent.press(screen.getByText('Start over'));
    expect(screen.getByLabelText('New conversations per day').props.value).toBe('1,000');
    expect(screen.queryByText('Finish entering new conversations per day before continuing.')).toBeNull();
  });

  test('Start over returns an edited preview to its baseline', async () => {
    const screen = await openLab(<Lab props={baseProps} />);
    const traffic = screen.getByLabelText('New conversations per day');
    await fireEvent(traffic, 'focus');
    await fireEvent.changeText(traffic, '2400');
    await fireEvent.changeText(traffic, '');
    await fireEvent.press(screen.getByText('Start over'));
    expect(screen.getByLabelText('New conversations per day').props.value).toBe('1,000');
  });

  test('Start over remains usable for an invalid unchanged preview and does not discard main estimate text', async () => {
    const screen = await openLab(
      <MobileThemeProvider>
        <NumericDraftScopeProvider active>
          <NumericField
            accessibilityHint="Main estimate tokens"
            label="Main user tokens"
            max={200000}
            value={500}
            suffix="tokens"
            onChange={() => undefined}
          />
          <SensitivityLab {...baseProps} />
        </NumericDraftScopeProvider>
      </MobileThemeProvider>,
    );
    await fireEvent.changeText(screen.getByLabelText('Main user tokens'), 'not finished');
    await fireEvent.changeText(screen.getByLabelText('New conversations per day'), '');
    await fireEvent.press(screen.getByText('Start over'));
    expect(screen.getByLabelText('New conversations per day').props.value).toBe('1,000');
    expect(screen.getByLabelText('Main user tokens').props.value).toBe('not finished');
  });
});
