import { fireEvent, render } from '@testing-library/react-native';
import { Catalog, type PricingCatalog } from '@promptspend/core';

import { findModels, matchesCommandSearch, SearchSheet } from '@/components/SearchSheet';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

const asOf = new Date('2026-08-31T12:00:00Z');
const catalog = new Catalog({
  schemaVersion: 2,
  generatedAt: asOf.toISOString(),
  providers: [{ id: 'test', name: 'Testco', country: 'US' }],
  models: [
    ['Dear 1', 9],
    ['Cheap 2', 0.1],
    ['Middle 3', 2],
  ].map(([name, price]) => ({
    id: name,
    providerId: 'test',
    displayName: name,
    status: 'current',
    contextWindow: 128000,
    pricing: { input: price, output: price },
    tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-31' },
  })),
} as PricingCatalog);

test('matches a question asked in ordinary words', () => {
  expect(
    matchesCommandSearch(
      'How do I select up to four models? Compare four selected models in one workload.',
      'how do I compare four models',
    ),
  ).toBe(true);
});

test('finds a model by its name or its company, and lists prices from the lowest', () => {
  expect(findModels(catalog, 'middle', asOf).map(({ id }) => id)).toEqual(['Middle 3']);
  expect(findModels(catalog, 'testco', asOf)).toHaveLength(3);
  expect(findModels(catalog, 'cheapest', asOf).map(({ id }) => id)).toEqual([
    'Cheap 2',
    'Middle 3',
    'Dear 1',
  ]);
});

test('opens a model, and offers something to try before anything is typed', async () => {
  const onSelectModel = jest.fn();
  const nothing = jest.fn();
  const view = await render(
    <SearchSheet
      asOf={asOf}
      catalog={catalog}
      favoriteIds={['Dear 1']}
      onClose={nothing}
      onHelp={nothing}
      onHome={nothing}
      onReset={nothing}
      onSection={nothing}
      onSelectModel={onSelectModel}
      onToggleComparison={nothing}
      onToggleFavorite={nothing}
      onTour={nothing}
      selectedComparisonIds={[]}
      visible
    />,
  );
  await fireEvent.press(view.getByText('cheapest'));
  expect(view.getByLabelText('Search models, prices and help').props.value).toBe('cheapest');
  await fireEvent.press(view.getByText('Cheap 2'));
  expect(onSelectModel).toHaveBeenCalledWith('Cheap 2');
});
