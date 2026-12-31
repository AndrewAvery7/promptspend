import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { Component, type ReactNode } from 'react';
import { Text } from 'react-native';

import { AppErrorBoundary, LateErrors, ScreenErrorBoundary } from '@/components/ErrorScreen';
import { onLateError, reportError } from '@/lib/errorReports';
import { DurableLaunchStore } from '@/state/durableLaunchStore';

const mockNavigate = jest.fn();
const mockReset = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('expo-linking', () => ({ openURL: jest.fn() }));
jest.mock('@/lib/errorReports', () => ({
  onLateError: jest.fn(() => () => undefined),
  reportError: jest.fn(async () => undefined),
}));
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

test('an error outside any screen brings up the whole-app screen, and Try again brings the app back', async () => {
  // What Expo Router does with the root layout's exported boundary.
  class Root extends Component<{ children: ReactNode }, { error: Error | null }> {
    state = { error: null as Error | null };
    static getDerivedStateFromError(caught: Error) {
      return { error: caught };
    }
    render() {
      return this.state.error ? (
        <AppErrorBoundary error={this.state.error} retry={async () => this.setState({ error: null })} />
      ) : (
        this.props.children
      );
    }
  }
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const screen = await render(
    <Root>
      <LateErrors />
      <Text>The app</Text>
    </Root>,
  );
  expect(screen.getByText('The app')).toBeTruthy();
  const show = jest.mocked(onLateError).mock.calls[0][0];
  await act(async () => show(error));
  expect(screen.getByRole('header', { name: 'This screen ran into a problem' })).toBeTruthy();
  expect(screen.queryByText('The app')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.getByText('The app')).toBeTruthy();
  expect(onLateError).toHaveBeenCalledTimes(2);
  quiet.mockRestore();
});
