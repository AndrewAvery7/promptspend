import { fireEvent, render } from '@testing-library/react-native';
import { Catalog, type PricingCatalog } from '@promptspend/core';

import { ModelDetails, modelForSlug } from '../ModelDetails';

const mockNavigate = jest.fn();
const mockLaunch = {
  comparisonIds: ['beta-2'],
  favorites: [],
  setComparisonIds: jest.fn(),
  setSelectedId: jest.fn(),
  toggleFavorite: jest.fn(),
};
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('@/state/useLaunchState', () => ({ useLaunchState: () => mockLaunch }));

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/components/PriceHistoryBlock', () => ({ PriceHistoryBlock: () => null }));
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));

const catalog = new Catalog({
  schemaVersion: 2,
  generatedAt: '2026-08-31T12:00:00.000Z',
  providers: [{ id: 'test', name: 'Test', country: 'US' }],
  models: ['alpha-1.5', 'beta-2'].map((id) => ({
    id,
    providerId: 'test',
    displayName: `Model ${id}`,
    status: 'current',
    contextWindow: 200_000,
    pricing: { input: 1, output: 2, cachedInput: 0.2 },
    tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-31' },
  })),
} as PricingCatalog);

const open = (slug: string, onClose = jest.fn()) => {
  const model = modelForSlug(catalog, slug)!;
  return (
    <ModelDetails
      asOf={new Date('2026-08-31T12:00:00.000Z')}
      catalog={catalog}
      model={model}
      onClose={onClose}
    />
  );
};

test("a link to a model's page opens that model, and closing it forgets the link", async () => {
  const closed = jest.fn();
  const screen = await render(open('alpha-1-5', closed));
  expect(screen.getByText(/Vendor page, verified 2026-08-31/)).toBeTruthy();
  expect(screen.getByLabelText('Model alpha-1.5 details')).toBeTruthy();
  // The same two decimals as every price beside it.
  expect(screen.getByText('$0.20')).toBeTruthy();
  await fireEvent.press(screen.getByText('Done'));
  expect(closed).toHaveBeenCalledTimes(1);
});

test('a link to a model that is not in the prices opens nothing', () => {
  expect(modelForSlug(catalog, 'gone')).toBeUndefined();
});

test('a model can be priced or added to the comparison from its details', async () => {
  const screen = await render(open('alpha-1-5'));
  await fireEvent.press(screen.getByText('Estimate with this model'));
  expect(mockLaunch.setSelectedId).toHaveBeenCalledWith('alpha-1.5');
  expect(mockNavigate).toHaveBeenLastCalledWith('/estimate');
  await fireEvent.press(screen.getByText('Add to comparison'));
  expect(mockLaunch.setComparisonIds).toHaveBeenCalledWith(['beta-2', 'alpha-1.5']);
  expect(mockNavigate).toHaveBeenLastCalledWith('/compare');
});
