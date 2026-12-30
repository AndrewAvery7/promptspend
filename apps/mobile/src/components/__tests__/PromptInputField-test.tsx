import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { PromptInputField } from '@/components/PromptInputField';
import { MAX_PASTE_CHARS } from '@/lib/promptInput';
import { MobileThemeProvider } from '@/theme/useMobileTheme';

const baseProps = {
  accessibilityHint: 'Typical system instructions sent with each request',
  input: { mode: 'text' as const, text: 'Private example' },
  label: 'System prompt',
  max: 2_000_000,
  modelName: 'Test Model',
  numericValue: 800,
  onNumericChange: jest.fn(),
  onTextChange: jest.fn(),
  pasting: true,
  placeholder: 'Paste system instructions',
  tokenEstimate: 321,
  tokensExact: false,
};

function renderField(overrides: Partial<typeof baseProps> = {}) {
  return render(
    <MobileThemeProvider>
      <PromptInputField {...baseProps} {...overrides} />
    </MobileThemeProvider>,
  );
}

describe('PromptInputField accessibility and privacy guards', () => {
  beforeEach(() => jest.clearAllMocks());

  test('shows a number box until somebody asks to paste', async () => {
    const screen = await renderField({ pasting: false });
    expect(screen.getByLabelText('System prompt').props.value).toBe('800');
    expect(screen.queryByLabelText('System prompt text')).toBeNull();
  });

  test('announces changing token estimates without exposing the prompt', async () => {
    const screen = await renderField();
    const count = screen.getByLabelText('About 321 tokens, estimated, for Test Model');

    expect(count.props.accessibilityLiveRegion).toBe('polite');
    expect(count.props.accessibilityLabel).not.toContain('Private example');
  });

  test('says whether the count is exact or an estimate', async () => {
    const estimated = await renderField();
    expect(estimated.getByText(/^About 321 tokens · stays on this device$/)).toBeTruthy();
    const exact = await renderField({ tokensExact: true });
    expect(exact.getByText(/^321 tokens, counted exactly · stays on this device$/)).toBeTruthy();
    expect(exact.getByLabelText('321 tokens, exact, for Test Model')).toBeTruthy();
  });

  test('disables autofill, honors Dynamic Type, and clamps oversized clipboard input', async () => {
    const onTextChange = jest.fn();
    const screen = await renderField({ onTextChange });
    const input = screen.getByLabelText('System prompt text');
    const oversized = 'x'.repeat(MAX_PASTE_CHARS + 10);

    expect(input.props.allowFontScaling).toBe(true);
    expect(input.props.autoComplete).toBe('off');
    expect(input.props.importantForAutofill).toBe('no');
    expect(input.props.maxLength).toBe(MAX_PASTE_CHARS);
    fireEvent.changeText(input, oversized);
    expect(onTextChange).toHaveBeenCalledWith(oversized.slice(0, MAX_PASTE_CHARS));
  });

  test('keeps the destructive clear action at least 44 points tall', async () => {
    const screen = await renderField();
    const clear = screen.getByRole('button', { name: 'Clear text' });

    expect(StyleSheet.flatten(clear.props.style).minHeight).toBeGreaterThanOrEqual(44);
  });
});
