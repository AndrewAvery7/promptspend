import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';

import { AppErrorBoundary, ScreenErrorBoundary } from '@/components/ErrorScreen';
import { reportError } from '@/lib/errorReports';
import { DurableLaunchStore } from '@/state/durableLaunchStore';

const mockNavigate = jest.fn();
const mockReset = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('expo-linking', () => ({ openURL: jest.fn() }));
jest.mock('@/lib/errorReports', () => ({ reportError: jest.fn(async () => undefined) }));
jest.mock('@/state/useLaunchState', () => ({ useLaunchState: () => ({ resetScenario: mockReset }) }));

const error = new Error('my private prompt');

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

test('explains, reassures, reports once and never shows the raw error', async () => {
  const retry = jest.fn(async () => undefined);
  const screen = await render(<ScreenErrorBoundary error={error} retry={retry} />);
  expect(screen.getByRole('header', { name: 'This screen ran into a problem' })).toBeTruthy();
  expect(screen.getByText('Your saved scenarios are safe on this device.')).toBeTruthy();
  expect(screen.queryByText(/private prompt/)).toBeNull();
  expect(reportError).toHaveBeenCalledTimes(1);
  expect(reportError).toHaveBeenCalledWith(error, 'screen');

  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(mockReset).not.toHaveBeenCalled();
});

test('a fresh estimate resets the numbers and goes to Estimate', async () => {
  const retry = jest.fn(async () => undefined);
  const screen = await render(<ScreenErrorBoundary error={error} retry={retry} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Start a fresh estimate' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/estimate'));
  expect(mockReset).toHaveBeenCalledTimes(1);
  expect(retry).toHaveBeenCalledTimes(1);
});

test('the whole-app screen clears the working estimate and keeps what was saved', async () => {
  const store = new DurableLaunchStore(AsyncStorage);
  await store.load();
  await store.mutate((state) => ({ ...state, favorites: ['a-model'], onboardingComplete: true }));
  const retry = jest.fn(async () => undefined);
  const screen = await render(<AppErrorBoundary error={error} retry={retry} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Start a fresh estimate' }));
  await waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
  const { state } = await new DurableLaunchStore(AsyncStorage).load();
  expect(state).toMatchObject({ activeDraft: null, favorites: ['a-model'], onboardingComplete: true });
});

test('gives the address when no mail app opens', async () => {
  jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('none'));
  const screen = await render(<AppErrorBoundary error={error} retry={async () => undefined} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Email support' }));
  await waitFor(() => expect(screen.getByText(/info@promptspend\.com/)).toBeTruthy());
});
