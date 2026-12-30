import { act, fireEvent, render } from '@testing-library/react-native';
import { useState, type ComponentProps } from 'react';
import { Dimensions, Pressable, StyleSheet, Text } from 'react-native';

import { digitsWidth, NumericField } from '@/components/NumericField';
import { NumericDraftScopeProvider } from '@/components/NumericDraftScope';
import {
  assertNumericDraftsValid,
  discardNumericDrafts,
  NumericDraftValidationError,
} from '@/lib/numericDrafts';
import { MobileThemeProvider } from '@/theme/useMobileTheme';

async function renderField(overrides: Partial<ComponentProps<typeof NumericField>> = {}) {
  const onChange = jest.fn();
  const screen = await render(
    <MobileThemeProvider>
      <NumericField
        accessibilityHint="Adjust the reasoning multiplier"
        label="Reasoning multiplier"
        max={5}
        min={1}
        onChange={onChange}
        step={0.1}
        suffix="×"
        value={1}
        {...overrides}
      />
    </MobileThemeProvider>,
  );
  return { onChange, screen };
}

describe('NumericField', () => {
  test('preserves incomplete decimal text but publishes complete values before blur', async () => {
    const { onChange, screen } = await renderField();
    const input = screen.getByLabelText('Reasoning multiplier');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '1.');
    expect(screen.getByLabelText('Reasoning multiplier').props.value).toBe('1.');
    expect(onChange).not.toHaveBeenCalled();

    await fireEvent.changeText(input, '1.5');
    expect(screen.getByLabelText('Reasoning multiplier').props.value).toBe('1.5');
    expect(onChange).toHaveBeenLastCalledWith(1.5);
    await fireEvent(input, 'blur');
    expect(onChange).toHaveBeenLastCalledWith(1.5);
  });

  test('writes a whole number with its separator, and still reads it while it is being edited', async () => {
    const { onChange, screen } = await renderField({ max: 100000, min: 0, step: 1, value: 1200 });
    const input = screen.getByLabelText('Reasoning multiplier');
    expect(input.props.value).toBe('1,200');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '1,2000');
    expect(onChange).toHaveBeenLastCalledWith(12000);
    await fireEvent.changeText(input, '1,200');
    await fireEvent.changeText(input, '1,20');
    expect(onChange).toHaveBeenLastCalledWith(120);
    await fireEvent(input, 'blur');
    expect(input.props.value).toBe('120');
  });

  test('does not read a pasted "1,5" as fifteen', async () => {
    const { onChange, screen } = await renderField({ max: 100000, min: 0, step: 1, value: 1200 });
    const input = screen.getByLabelText('Reasoning multiplier');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '1,5');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('normalizes a comma decimal separator', async () => {
    const { onChange, screen } = await renderField();
    const input = screen.getByLabelText('Reasoning multiplier');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '2,5');
    expect(screen.getByLabelText('Reasoning multiplier').props.value).toBe('2,5');
    await fireEvent(input, 'blur');
    expect(onChange).toHaveBeenLastCalledWith(2.5);
  });

  test('retains an out-of-range draft and blocks use of the old value', async () => {
    const { onChange, screen } = await renderField();
    const input = screen.getByLabelText('Reasoning multiplier');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '9');
    await fireEvent(input, 'blur');

    expect(onChange).not.toHaveBeenCalled();
    expect(input.props.value).toBe('9');
    expect(screen.getByText('Enter a number between 1 and 5.').props.accessibilityLiveRegion).toBe('polite');
  });

  test('retains an empty draft with actionable feedback instead of silently reverting', async () => {
    const { onChange, screen } = await renderField({ value: 2 });
    const input = screen.getByLabelText('Reasoning multiplier');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '');
    await fireEvent(input, 'blur');

    expect(onChange).not.toHaveBeenCalled();
    expect(input.props.value).toBe('');
    expect(screen.getByText('Finish entering reasoning multiplier before continuing.')).toBeTruthy();
  });

  test('an action without blur sees the latest valid state, and incomplete drafts block it', async () => {
    const used = jest.fn();
    function Harness() {
      const [value, setValue] = useState(1);
      const [error, setError] = useState('');
      return (
        <MobileThemeProvider>
          <NumericField
            accessibilityHint="Reasoning tokens"
            label="Multiplier"
            min={1}
            max={5}
            step={0.1}
            suffix="×"
            value={value}
            onChange={setValue}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share"
            onPress={() => {
              try {
                assertNumericDraftsValid();
                used(value);
              } catch (cause) {
                setError((cause as Error).message);
              }
            }}
          >
            <Text>Share</Text>
          </Pressable>
          <Text>{error}</Text>
        </MobileThemeProvider>
      );
    }
    const screen = await render(<Harness />);
    const input = screen.getByLabelText('Multiplier');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '1.15');
    expect(input.props.value).toBe('1.15');
    await fireEvent.press(screen.getByLabelText('Share'));
    expect(used).toHaveBeenLastCalledWith(1.2);
    expect(input.props.value).toBe('1.2');

    await fireEvent.changeText(input, '2.');
    await fireEvent.press(screen.getByLabelText('Share'));
    expect(used).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('Finish entering multiplier before continuing.').length).toBeGreaterThan(0);
    expect(input.props.value).toBe('2.');

    await fireEvent.changeText(input, '2.7');
    await fireEvent.press(screen.getByLabelText('Share'));
    expect(used).toHaveBeenLastCalledWith(2.7);
  });

  test('a pending parent render cannot let an action consume old state', async () => {
    const { screen } = await renderField();
    await fireEvent(screen.getByLabelText('Reasoning multiplier'), 'focus');
    await fireEvent.changeText(screen.getByLabelText('Reasoning multiplier'), '3');
    // This fixture deliberately never updates the value prop after onChange.
    let error: unknown;
    await act(() => {
      try {
        assertNumericDraftsValid();
      } catch (cause) {
        error = cause;
      }
    });
    expect(error).toBeInstanceOf(NumericDraftValidationError);
    expect((error as Error).message).toMatch(/Updating estimate/);
  });

  test('large pasted values are retained with an error, never maxLength-truncated', async () => {
    const { screen, onChange } = await renderField();
    const input = screen.getByLabelText('Reasoning multiplier');
    const text = '12345678901234567890';
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, text);
    expect(input.props.maxLength).toBeUndefined();
    expect(input.props.value).toBe(text);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('leaving a tab excludes and clears its invalid transient draft', async () => {
    function Harness({ active }: { active: boolean }) {
      return (
        <MobileThemeProvider>
          <NumericDraftScopeProvider active={active}>
            <NumericField
              accessibilityHint="Reasoning tokens"
              label="Multiplier"
              min={1}
              max={5}
              step={0.1}
              suffix="×"
              value={1}
              onChange={jest.fn()}
            />
          </NumericDraftScopeProvider>
        </MobileThemeProvider>
      );
    }
    const screen = await render(<Harness active />);
    await fireEvent(screen.getByLabelText('Multiplier'), 'focus');
    await fireEvent.changeText(screen.getByLabelText('Multiplier'), '');
    await screen.rerender(<Harness active={false} />);
    expect(() => assertNumericDraftsValid()).not.toThrow();
    await screen.rerender(<Harness active />);
    expect(screen.getByLabelText('Multiplier').props.value).toBe('1');
    expect(() => assertNumericDraftsValid()).not.toThrow();
  });

  test('an external action updates focused text, and explicit reset can discard an invalid draft', async () => {
    function Harness() {
      const [value, setValue] = useState(1);
      return (
        <MobileThemeProvider>
          <NumericField
            accessibilityHint="Reasoning tokens"
            label="Multiplier"
            min={1}
            max={5}
            step={0.1}
            suffix="×"
            value={value}
            onChange={setValue}
          />
          <Pressable accessibilityLabel="Apply preset" onPress={() => setValue(3)}>
            <Text>Preset</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Reset"
            onPress={() => {
              discardNumericDrafts();
              setValue(3);
            }}
          >
            <Text>Reset</Text>
          </Pressable>
        </MobileThemeProvider>
      );
    }
    const screen = await render(<Harness />);
    const input = screen.getByLabelText('Multiplier');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '1.5');
    await fireEvent.press(screen.getByLabelText('Apply preset'));
    expect(input.props.value).toBe('3');
    await fireEvent.changeText(input, '');
    await fireEvent.press(screen.getByLabelText('Reset'));
    expect(input.props.value).toBe('3');
    expect(() => assertNumericDraftsValid()).not.toThrow();
  });
});

test('the box is as wide as its number, so the label beside it always has room', async () => {
  const props = { accessibilityHint: '', label: 'Users', max: 1e9, onChange: jest.fn(), suffix: 'users' };
  const width = async (value: number) => {
    const view = await render(
      <MobileThemeProvider>
        <NumericField {...props} value={value} />
      </MobileThemeProvider>,
    );
    const { width } = StyleSheet.flatten(view.getByLabelText('Users').props.style);
    await view.unmount();
    return width;
  };
  expect(await width(0)).toBe(56);
  expect(await width(250_000_000)).toBeGreaterThanOrEqual(9 * 9.6);
  expect(digitsWidth('250000000', 1.3)).toBeGreaterThanOrEqual(9 * 9.6 * 1.3);
});

test('the box grows only when it has a line to itself', async () => {
  const grows = async (fontScale: number) => {
    const screen = { fontScale, height: 800, scale: 2, width: 390 };
    await act(() => Dimensions.set({ screen, window: screen }));
    const view = await renderField({ note: 'A failed request is billed, and so is its replacement.' });
    const { flexGrow } = StyleSheet.flatten(view.screen.getByLabelText('Reasoning multiplier').props.style);
    await view.screen.unmount();
    return Boolean(flexGrow);
  };
  const before = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
  // Beside its label, a growing box takes the whole row on a phone and hides the label.
  expect(await grows(1)).toBe(false);
  expect(await grows(2)).toBe(true);
  await act(() => Dimensions.set(before));
});
