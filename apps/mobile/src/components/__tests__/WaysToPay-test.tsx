import { fireEvent, render } from '@testing-library/react-native';

import { WaysToPay } from '../WaysToPay';
import type { SavingsLever } from '@/lib/savingsPlaybook';

const mockNavigate = jest.fn();
const mockSetComparisonIds = jest.fn();
let mockCompared: string[] = [];
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});
jest.mock('@/state/useLaunchState', () => ({
  useLaunchState: () => ({ comparisonIds: mockCompared, setComparisonIds: mockSetComparisonIds }),
}));

const lever = (id: string, monthlySavings: number, more: Partial<SavingsLever> = {}): SavingsLever => ({
  annualSavings: monthlySavings * 12,
  caution: 'Check it.',
  detail: `About ${id}.`,
  id,
  kind: 'model',
  monthlySavings,
  percentSavings: 0.5,
  proposedModelId: id,
  title: `Switch to ${id}`,
  ...more,
});
const LEVERS = [
  lever('small', 6353),
  lever('batch', 5778, { kind: 'batch', proposedModelId: undefined, title: 'Send work in batches' }),
  lever('third', 10),
];
const show = (levers = LEVERS) => render(<WaysToPay levers={levers} modelId="mine" />);

beforeEach(() => jest.clearAllMocks());

test('shows the two biggest savings, amount first', async () => {
  mockCompared = [];
  const screen = await show();
  expect(screen.getByText('$6,353 a month less with small')).toBeTruthy();
  expect(screen.getByText('$5,778 a month less: send work in batches')).toBeTruthy();
  expect(screen.queryByText(/third/)).toBeNull();
});

test('adds both models to the comparison when there is room', async () => {
  mockCompared = ['a', 'b'];
  const screen = await show();
  await fireEvent.press(screen.getByText(/less with small/));
  expect(mockSetComparisonIds).toHaveBeenCalledWith(['a', 'b', 'mine', 'small']);
  expect(mockNavigate).toHaveBeenCalledWith('/compare');
});

test('asks which model to replace when four are compared, and drops none itself', async () => {
  mockCompared = ['mine', 'a', 'b', 'c'];
  const screen = await show();
  await fireEvent.press(screen.getByText(/less with small/));
  expect(mockSetComparisonIds).not.toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith('/compare?swap=mine%2Csmall');
});

test('fills the last place and asks about the model that does not fit', async () => {
  mockCompared = ['a', 'b', 'c'];
  const screen = await show();
  await fireEvent.press(screen.getByText(/less with small/));
  expect(mockSetComparisonIds).toHaveBeenCalledWith(['a', 'b', 'c', 'mine']);
  expect(mockNavigate).toHaveBeenCalledWith('/compare?swap=mine%2Csmall');
});

test('opens the list on Estimate for a saving that is not another model', async () => {
  const screen = await show();
  await fireEvent.press(screen.getByText(/send work in batches/));
  expect(mockNavigate).toHaveBeenCalledWith('/estimate?ways=1');
});
