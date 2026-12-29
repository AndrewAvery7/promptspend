import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Updates from 'expo-updates';
import { Keyboard } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { UpdateReadyBar } from '../UpdateReadyBar';
import { drawRolloutGroup, isRolloutGroup } from '@/lib/appUpdates';
import { MobileThemeProvider } from '@/theme/useMobileTheme';

jest.mock('expo-updates', () => ({
  isEnabled: false,
  reloadAsync: jest.fn(() => Promise.resolve()),
  useUpdates: jest.fn(() => ({ isUpdatePending: true })),
}));

const useUpdates = Updates.useUpdates as jest.Mock;
const listeners: Record<string, () => void> = {};

beforeEach(() => {
  jest.clearAllMocks();
  useUpdates.mockReturnValue({ isUpdatePending: true });
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: () => void) => {
    listeners[name] = listener;
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
});

const bar = () =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <MobileThemeProvider>
        <UpdateReadyBar />
      </MobileThemeProvider>
    </SafeAreaProvider>,
  );

it('restarts into a downloaded update only when asked', async () => {
  await bar();
  expect(screen.getByText('An improved version is ready')).toBeTruthy();
  expect(Updates.reloadAsync).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Restart' }));
  expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
});

it('stays out of the way while someone types, and can be put off', async () => {
  await bar();
  await act(async () => listeners.keyboardDidShow!());
  expect(screen.queryByText('An improved version is ready')).toBeNull();
  await act(async () => listeners.keyboardDidHide!());
  await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByText('An improved version is ready')).toBeNull();
});

it('shows nothing when no update is waiting', async () => {
  useUpdates.mockReturnValue({ isUpdatePending: false });
  await bar();
  expect(screen.queryByText('An improved version is ready')).toBeNull();
});

it('draws one of the rollout groups', () => {
  expect(drawRolloutGroup(() => 0)).toBe('0');
  expect(drawRolloutGroup(() => 0.9999)).toBe('19');
  expect(isRolloutGroup('19')).toBe(true);
  for (const bad of [undefined, '', '20', 'x']) expect(isRolloutGroup(bad)).toBe(false);
});
