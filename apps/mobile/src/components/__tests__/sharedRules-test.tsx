import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Catalog, compareModels, DEFAULT_SCENARIO, type PricingCatalog } from '@promptspend/core';
import { buildInsights } from '@promptspend/core/engine/insights';

import { EmailAlertCenter } from '../EmailAlertCenter';
import { ScenarioInsights } from '../ScenarioInsights';
import { SearchSheet } from '../SearchSheet';
import CompareScreen from '@/app/compare';
import { DEFAULT_WORKLOAD } from '@/state/useLaunchState';
import { setRegionForTests } from '@/lib/format';
import { createDefaultPromptInputs } from '@/lib/promptInput';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  router: { navigate: (to: string) => mockNavigate(to) },
  useIsFocused: () => true,
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ navigate: mockNavigate, setParams: jest.fn() }),
}));
const mockLaunch = jest.fn();
jest.mock('@/state/useLaunchState', () => ({
  ...jest.requireActual('@/state/useLaunchState'),
  PauseLaunchState: ({ children }: { children: ReactNode }) => children,
  useLaunchState: () => mockLaunch(),
}));
jest.mock('@/components/WebDocumentHead', () => ({ WebDocumentHead: () => null }));
jest.mock('@/components/GuidedTour', () => ({
  TourTarget: ({ children }: { children: ReactNode }) => children,
  useGuidedTour: () => ({ startTour: jest.fn() }),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-webview', () => ({ WebView: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
  };
});
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});
jest.mock('@/lib/emailAlerts', () => ({
  ...jest.requireActual('@/lib/emailAlerts'),
  fetchAlertsConfig: jest.fn(async () => ({
    emailEnabled: true,
    turnstileRequired: false,
    turnstileSiteKey: null,
  })),
}));

const catalog = new Catalog({
  schemaVersion: 2,
  generatedAt: '2026-08-31T12:00:00.000Z',
  providers: [{ id: 'test', name: 'Test', country: 'US' }],
  models: ['Alpha 1', 'Beta 2'].map((name, index) => ({
    id: name,
    providerId: 'test',
    displayName: name,
    status: 'current',
    contextWindow: 128000,
    pricing: { input: 1 + index * 2, output: 2 + index * 5 },
    tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-31' },
  })),
} as PricingCatalog);
const rows = compareModels(catalog.primaryModels, DEFAULT_WORKLOAD, DEFAULT_WORKLOAD);
const nothing = jest.fn();

afterEach(() => setRegionForTests());

test('opens on the same estimate as the website', () => {
  expect(DEFAULT_SCENARIO).toMatchObject(DEFAULT_WORKLOAD);
});

test('explains a scenario in the website’s own sentences', async () => {
  const revenue = DEFAULT_WORKLOAD.revenuePerUserPerMonth;
  const screen = await render(
    <ScenarioInsights onLearn={nothing} revenuePerUser={revenue} rows={rows} workload={DEFAULT_WORKLOAD} />,
  );
  const insights = buildInsights(rows, DEFAULT_WORKLOAD, revenue);
  expect(insights.length).toBeGreaterThan(2);
  for (const { text } of insights) expect(screen.getByText(text.replaceAll('*', ''))).toBeTruthy();
});

test('writes the figures inside those sentences for the phone’s region', async () => {
  setRegionForTests('de-DE');
  const screen = await render(
    <ScenarioInsights onLearn={nothing} revenuePerUser={0} rows={rows} workload={DEFAULT_WORKLOAD} />,
  );
  expect(screen.getByText(/costs \d+,\d× what/)).toBeTruthy();
});

test('search opens Images and Video', async () => {
  const screen = await render(
    <SearchSheet
      asOf={new Date('2026-08-31T12:00:00Z')}
      catalog={catalog}
      favoriteIds={[]}
      onClose={nothing}
      onHelp={nothing}
      onHome={nothing}
      onReset={nothing}
      onSection={nothing}
      onSelectModel={nothing}
      onToggleComparison={nothing}
      onToggleFavorite={nothing}
      onTour={nothing}
      selectedComparisonIds={[]}
      visible
    />,
  );
  for (const [query, words, to] of [
    ['images', 'Go to Images', '/images'],
    ['video', 'Go to Video', '/video'],
  ]) {
    await fireEvent.changeText(screen.getByLabelText('Search models, prices and help'), query);
    await fireEvent.press(screen.getByText(words));
    expect(mockNavigate).toHaveBeenLastCalledWith(to);
  }
});

test('a comparison leads to the alert form with its models chosen', async () => {
  const requestAlertsFor = jest.fn();
  mockLaunch.mockReturnValue({
    catalogResult: { catalog, refreshedAt: new Date(), source: 'network', warning: null },
    comparisonIds: ['Alpha 1', 'Beta 2'],
    favorites: [],
    promptInputs: createDefaultPromptInputs(),
    reasoningMultiplier: 1,
    requestAlertsFor,
    selectedId: 'Alpha 1',
    workload: DEFAULT_WORKLOAD,
  });
  const comparison = await render(<CompareScreen />);
  await fireEvent.press(comparison.getByRole('button', { name: 'Get price alerts for these models' }));
  expect(requestAlertsFor).toHaveBeenCalledWith(['Alpha 1', 'Beta 2']);
  expect(mockNavigate).toHaveBeenLastCalledWith('/data?view=alerts');

  const form = await render(<EmailAlertCenter catalog={catalog} />);
  await act(async () => undefined);
  expect(form.queryByText('Edit 2 selected')).toBeNull();
  await form.rerender(
    <EmailAlertCenter catalog={catalog} request={{ modelIds: ['Alpha 1', 'Beta 2', 'gone'] }} />,
  );
  expect(form.getByText('Edit 2 selected')).toBeTruthy();
});
