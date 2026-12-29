import { fireEvent, render } from '@testing-library/react-native';
import { Keyboard, Platform, type TextInputInstance } from 'react-native';

import { NumberKeyboardBar } from '../NumberKeyboardBar';
import { NumericField } from '../NumericField';
import { moveToField, registerField } from '@/lib/fieldOrder';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

const original = Platform.OS;
beforeEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' }));
afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: original }));

test('has Done, which closes the keyboard, and an arrow each way', async () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  const move = jest.fn();
  const screen = await render(<NumberKeyboardBar id="bar" onMove={move} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Previous field' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Next field' }));
  expect(move.mock.calls).toEqual([[-1], [1]]);
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

// React Native attaches a bar to one field only, so a shared ID leaves the others without.
test('every field has a bar of its own', async () => {
  const field = (label: string) => (
    <NumericField accessibilityHint="" label={label} max={9} onChange={jest.fn()} suffix="x" value={1} />
  );
  const screen = await render(
    <>
      {field('One')}
      {field('Two')}
    </>,
  );
  const ids = ['One', 'Two'].map((label) => screen.getByLabelText(label).props.inputAccessoryViewID);
  expect(new Set(ids).size).toBe(2);
  expect(ids.every(Boolean)).toBe(true);
});

test('moves by place on screen, skips other tabs, and closes after the last', async () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  dismiss.mockClear();
  const make = (y: number, active = true) => {
    const focus = jest.fn();
    const input = { focus, measureInWindow: (done: (x: number, y: number) => void) => done(0, y) };
    const field = { isActive: () => active, input: () => input as unknown as TextInputInstance };
    return { field, focus, stop: registerField(field) };
  };
  const last = make(300);
  const first = make(100);
  const hidden = make(150, false);
  const middle = make(200);
  await moveToField(first.field, 1);
  expect(middle.focus).toHaveBeenCalledTimes(1);
  await moveToField(last.field, -1);
  expect(middle.focus).toHaveBeenCalledTimes(2);
  expect(hidden.focus).not.toHaveBeenCalled();
  await moveToField(first.field, -1);
  expect(dismiss).not.toHaveBeenCalled();
  await moveToField(last.field, 1);
  expect(dismiss).toHaveBeenCalledTimes(1);
  [last, first, hidden, middle].forEach(({ stop }) => stop());
});
