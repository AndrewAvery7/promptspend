import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Catalog, type Model } from '@promptspend/core';

import worked from '../../../../../packages/core/src/engine/worked-bills.json';
import { NumericDraftScopeProvider } from '@/components/NumericDraftScope';
import { OptionsRow } from '@/components/WorkloadForm';
import { loadMobileCatalog } from '@/data/catalog';
import { DEFAULT_WORKLOAD, LaunchStateProvider, useLaunchState } from '@/state/useLaunchState';
import { useScenarioPricing } from '@/state/useScenarioPricing';
import { MobileThemeProvider } from '@/theme/useMobileTheme';

jest.mock('@/data/catalog', () => ({
  ...jest.requireActual('@/data/catalog'),
  loadMobileCatalog: jest.fn(),
  readSavedCatalog: jest.fn(async () => null),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
  };
});
jest.mocked(loadMobileCatalog).mockResolvedValue({
  catalog: new Catalog({
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    providers: [
      { id: 'anthropic', name: 'Anthropic', country: 'US' },
      { id: 'openai', name: 'OpenAI', country: 'US' },
    ],
    models: worked.models as Model[],
  }),
  refreshedAt: new Date(),
  source: 'network',
  warning: null,
});

const SUPPORT = { ...DEFAULT_WORKLOAD, systemTokens: 1200, userTokens: 280, outputTokens: 700 };

function Screen() {
  const { setWorkload } = useLaunchState();
  const { selected } = useScenarioPricing();
  if (!selected) return null;
  return (
    <>
      <Text testID="cost">{selected.scaled.perMonth.toFixed(2)}</Text>
      <Text onPress={() => setWorkload(SUPPORT)}>Support bot</Text>
      <OptionsRow priced={selected} />
    </>
  );
}

/** Claude Sonnet 5 on six turns: 23,580 tokens in and 4,200 out, 75,000 times a month. */
test('the caching questions and the other options change the bill, in the website words', async () => {
  const view = await render(
    <MobileThemeProvider>
      <LaunchStateProvider>
        <NumericDraftScopeProvider active>
          <Screen />
        </NumericDraftScopeProvider>
      </LaunchStateProvider>
    </MobileThemeProvider>,
  );
  const costs = (dollars: string) =>
    waitFor(() =>
      expect(view.getByTestId('cost', { includeHiddenElements: true })).toHaveTextContent(dollars),
    );
  await waitFor(() => view.getByLabelText('Options. Caching off · Batch off'));
  await fireEvent.press(view.getByText('Support bot'));
  await costs('6687.00');
  await fireEvent.press(view.getByLabelText(/^Options\. /));

  // 17,200 of the tokens are read back at a tenth of the price; the other 6,380 cost a quarter more to save.
  await fireEvent(view.getByLabelText('Reuse the conversation so far?'), 'valueChange', true);
  await costs(((17_200 * 0.2 + 6_380 * 2.5 + 4_200 * 10) * 0.075).toFixed(2));
  expect(view.getByText('73% of input comes from the cache.')).toBeTruthy();

  await fireEvent(
    view.getByLabelText('Is the system prompt shared across conversations?'),
    'valueChange',
    true,
  );
  await costs(((18_400 * 0.2 + 5_180 * 2.5 + 4_200 * 10) * 0.075).toFixed(2));

  await fireEvent(view.getByLabelText('Reuse the conversation so far?'), 'valueChange', false);
  await fireEvent(
    view.getByLabelText('Is the system prompt shared across conversations?'),
    'valueChange',
    false,
  );
  await fireEvent.press(view.getByRole('radio', { name: 'Within 24 hours (batch)' }));
  await costs('3343.50');
  await fireEvent.press(view.getByRole('radio', { name: 'Right away' }));
  await costs('6687.00');

  const days = view.getByLabelText('Days used in a month');
  await fireEvent(days, 'focus');
  await fireEvent.changeText(days, '20');
  await costs('4458.00');
});
