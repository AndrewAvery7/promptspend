import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';

import { CLOSE_AFTER_DRAG, closesSheet, Sheet } from '@/components/Sheet';

jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

afterEach(() => jest.restoreAllMocks());

test('a long or a quick swipe down closes it, a small or an upward one does not', () => {
  expect(closesSheet(CLOSE_AFTER_DRAG + 1, 0)).toBe(true);
  expect(closesSheet(40, 1.2)).toBe(true);
  expect(closesSheet(40, 0.1)).toBe(false);
  expect(closesSheet(5, 3)).toBe(false);
  expect(closesSheet(-200, -2)).toBe(false);
});

test('closes from its closing word and from the phone’s Back', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const onClose = jest.fn();
  const view = await render(
    <Sheet onClose={onClose} testID="sheet" title="Appearance" visible>
      <Text>Inside</Text>
    </Sheet>,
  );
  await fireEvent.press(view.getByRole('button', { name: 'Done, close Appearance' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  await act(async () => view.getByTestId('sheet').props.onRequestClose());
  expect(onClose).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(view.getByTestId('sheet').props.animationType).toBe('none'));
});
