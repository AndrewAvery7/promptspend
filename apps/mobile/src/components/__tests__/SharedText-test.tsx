import { act, render } from '@testing-library/react-native';
import { Alert, AppState, type AppStateStatus } from 'react-native';

import { SharedText } from '@/components/SharedText';
import { createDefaultPromptInputs, type PromptInputState } from '@/lib/promptInput';
import { takeSharedText } from '@/lib/sharedText';

const mockNavigate = jest.fn();
let mockLaunch: Record<string, unknown>;
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('@/lib/sharedText', () => ({ takeSharedText: jest.fn(() => null) }));
jest.mock('@/state/useLaunchState', () => ({ useLaunchState: () => mockLaunch }));

const take = jest.mocked(takeSharedText);
let inputs: PromptInputState;
const launch = (over = {}) => ({
  catalogResult: null,
  hydrated: true,
  onboardingComplete: true,
  promptInputs: inputs,
  selectedId: 'x',
  setPromptInputs: (change: (current: PromptInputState) => PromptInputState) => {
    inputs = change(inputs);
  },
  setWorkload: jest.fn(),
  ...over,
});

let listeners: ((state: AppStateStatus) => void)[];
beforeEach(() => {
  jest.clearAllMocks();
  listeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener);
    return { remove: jest.fn() };
  });
  inputs = createDefaultPromptInputs();
  mockLaunch = launch();
});

test('text shared while the app was closed waits for the welcome screen, then opens Estimate', async () => {
  take.mockReturnValueOnce('A question');
  mockLaunch = launch({ onboardingComplete: false });
  const view = await render(<SharedText />);
  expect(mockNavigate).not.toHaveBeenCalled();
  mockLaunch = launch();
  await view.rerender(<SharedText />);
  expect(inputs.user).toEqual({ mode: 'text', text: 'A question' });
  expect(mockNavigate).toHaveBeenCalledWith('/estimate?paste=1');
});

test('text shared while the app was open never replaces typed text without asking', async () => {
  inputs.user = { mode: 'text', text: 'Mine' };
  mockLaunch = launch();
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<SharedText />);
  take.mockReturnValueOnce('Theirs');
  await act(async () => {
    for (const listener of listeners) listener('background');
    for (const listener of listeners) listener('active');
  });
  expect(inputs.user.text).toBe('Mine');
  await act(async () => ask.mock.calls[0]![2]!.find(({ text }) => text === 'Replace')!.onPress!());
  expect(inputs.user.text).toBe('Theirs');
});
