import { fireEvent, render } from '@testing-library/react-native';
import { Catalog, type PricingCatalog } from '@promptspend/core';

import { CatalogExplorer } from '../CatalogExplorer';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/components/PriceHistoryBlock', () => ({ PriceHistoryBlock: () => null }));
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});
jest.mock('react-native-safe-area-context', () => ({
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
    pricing: { input: 1, output: 2 },
    tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-31' },
  })),
} as PricingCatalog);

const explorer = (linkedModel: string | undefined, onLinkedModelClosed = jest.fn()) => (
  <CatalogExplorer
    asOf={new Date('2026-08-31T12:00:00.000Z')}
    catalog={catalog}
    favoriteIds={[]}
    linkedModel={linkedModel}
    onLinkedModelClosed={onLinkedModelClosed}
    onToggle={() => true}
    onToggleFavorite={() => undefined}
    selectedIds={[]}
  />
);

test("a link to a model's page opens that model, and closing it forgets the link", async () => {
  const closed = jest.fn();
  const screen = await render(explorer('alpha-1-5', closed));
  expect(screen.getByText(/Vendor page, verified 2026-08-31/)).toBeTruthy();
  expect(screen.getByLabelText('Model alpha-1.5 details')).toBeTruthy();
  await fireEvent.press(screen.getByText('Close'));
  expect(closed).toHaveBeenCalledTimes(1);
});

test('a link to a model that is not in the prices opens nothing', async () => {
  const screen = await render(explorer('gone'));
  expect(screen.queryByText(/Vendor page, verified/)).toBeNull();
});
