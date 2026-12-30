import { PLAIN_ASSUMPTIONS } from '@/lib/costAssumptions';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { Catalog, DEFAULT_SHARE_RECEIPT, type PricingCatalog } from '@promptspend/core';
import { Alert, Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CompareScreen from '../compare';
import PricesScreen from '../data';
import EstimateScreen from '../estimate';
import HomeScreen from '../home';
import LearnScreen from '../learn';
import ReceiptScreen from '../receipt';

const mockNavigate = jest.fn();
const mockSetParams = jest.fn();
const mockLaunchState = jest.fn();
let mockFocused = true;
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ navigate: mockNavigate, setParams: mockSetParams }),
}));

jest.mock('@/state/useLaunchState', () => {
  const actual = jest.requireActual('@/state/useLaunchState');
  return {
    ...actual,
    PauseLaunchState: ({ children }: { children: unknown }) => children,
    useLaunchState: () => mockLaunchState(),
  };
});

jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return {
    useMobileTheme: () => ({
      accent: 'cobalt',
      canvas: 'cool',
      isDark: false,
      mode: 'light',
      setAccent: jest.fn(),
      setCanvas: jest.fn(),
      setMode: jest.fn(),
      theme: createMobileTheme(false, 'cobalt', 'cool'),
    }),
  };
});

jest.mock('@/components/GuidedTour', () => ({
  TourTarget: ({ children }: { children: React.ReactNode }) => children,
  useGuidedTour: () => ({ startTour: jest.fn() }),
}));

jest.mock('@/components/EmailAlertCenter', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return { EmailAlertCenter: () => React.createElement(Text, null, 'Email alert controls') };
});

jest.mock('@/components/WebDocumentHead', () => ({ WebDocumentHead: () => null }));

const PRICING: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: '2026-08-16T12:00:00.000Z',
  providers: [
    {
      id: 'anthropic',
      name: 'Anthropic',
      country: 'US',
      pricingUrl: 'https://www.anthropic.com/pricing',
    },
  ],
  models: [
    {
      id: 'claude-sonnet-5',
      providerId: 'anthropic',
      displayName: 'Claude Sonnet 5',
      status: 'current',
      contextWindow: 1_000_000,
      pricing: { input: 3, output: 15, cachedInput: 0.3 },
      tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5 },
      capabilities: { reasoning: true, vision: true },
      provenance: {
        source: 'vendor',
        lastVerified: '2026-08-16',
        verifiedUrl: 'https://www.anthropic.com/pricing',
      },
    },
  ],
};

const catalog = new Catalog(PRICING);
const noop = jest.fn();

function launchState() {
  return {
    applySharedScenario: noop,
    applyPreset: noop,
    answerCaching: noop,
    assumptions: PLAIN_ASSUMPTIONS,
    batchEnabled: false,
    cacheEnabled: false,
    cacheSharePercent: 0,
    catalogError: null,
    catalogResult: {
      catalog,
      refreshedAt: new Date('2026-08-16T12:00:00.000Z'),
      source: 'network',
      warning: null,
    },
    clearRestoredPasteNotice: noop,
    comparisonIds: ['claude-sonnet-5'],
    completeOnboarding: noop,
    deleteScenario: noop,
    duplicateScenario: noop,
    favorites: [],
    hydrated: true,
    onboardingComplete: true,
    persistenceNotice: null,
    persistenceBlocked: false,
    promptInputs: {
      system: { mode: 'tokens', text: '' },
      user: { mode: 'tokens', text: '' },
      output: { mode: 'tokens', text: '' },
    },
    reasoningMultiplier: 1,
    recoverScenario: noop,
    refreshCatalog: noop,
    refreshing: false,
    renameScenario: noop,
    resetOnboarding: noop,
    resetScenario: noop,
    restoreScenario: noop,
    restoredPasteFields: [],
    savedScenarios: [],
    saveScenario: noop,
    selectedId: 'claude-sonnet-5',
    setBatchEnabled: noop,
    setCacheEnabled: noop,
    setCacheSharePercent: noop,
    setComparisonIds: noop,
    setModelsWatched: noop,
    setPromptInputs: noop,
    setReasoningMultiplier: noop,
    setSelectedId: noop,
    setWorkload: noop,
    toggleFavorite: noop,
    workload: {
      conversationsPerDay: 100,
      monthlyActiveUsers: 50,
      outputTokens: 200,
      revenuePerUserPerMonth: 0,
      systemTokens: 300,
      turns: 1,
      userTokens: 100,
    },
  };
}

describe('top-level route screens', () => {
  beforeEach(() => {
    mockFocused = true;
    mockParams = {};
    mockLaunchState.mockReturnValue(launchState());
    mockNavigate.mockClear();
    mockSetParams.mockClear();
  });

  afterEach(cleanup);

  test('Receipt validates the reply, clears the raw paste, and forgets the chat when leaving', async () => {
    const wrapper = () => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, bottom: 34, left: 0, right: 0 },
        }}
      >
        <ReceiptScreen />
      </SafeAreaProvider>
    );
    const view = await render(wrapper());
    // Nothing to share, and no table of unknowns, before there is a reply.
    expect(view.queryByRole('button', { name: 'Share as text' })).toBeNull();
    expect(view.queryByRole('image')).toBeNull();
    await fireEvent.press(view.getByText('Use a text box'));
    await fireEvent.changeText(view.getByLabelText('The AI’s reply'), '{"conversation":"one"}');
    await fireEvent.press(view.getByText('Read this reply'));
    expect(view.getByText(/JSON is missing receipt fields/)).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Share as text' })).toBeNull();
    await fireEvent.changeText(
      view.getByLabelText('The AI’s reply'),
      JSON.stringify({ ...DEFAULT_SHARE_RECEIPT, currentModel: 'Audited model' }),
    );
    await fireEvent.press(view.getByText('Read this reply'));
    expect(view.queryByLabelText('The AI’s reply')).toBeNull();
    expect(view.getByRole('button', { name: 'Share as text' })).toBeEnabled();
    expect(view.getByRole('image').props.accessibilityLabel).toContain('Audited model');
    mockFocused = false;
    await view.rerender(wrapper());
    expect(view.queryByRole('image')).toBeNull();
    mockFocused = true;
    await view.rerender(wrapper());
    expect(view.queryByRole('image')).toBeNull();
    await fireEvent.press(view.getByText('Use a text box'));
    expect(view.getByLabelText('The AI’s reply').props.value).toBe('');
  });

  const inApp = (Screen: () => React.ReactNode, width = 390, height = 844) => (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width, height },
        insets: { top: 44, bottom: 34, left: 0, right: 0 },
      }}
    >
      <Screen />
    </SafeAreaProvider>
  );

  test.each([
    ['Home', HomeScreen, 'PromptSpend', /^\$[\d.,]+ a month, \$[\d.,]+ a conversation$/],
    ['Estimate', EstimateScreen, 'Estimate', /^Live estimate\. Claude Sonnet 5, \$/],
    ['Compare', CompareScreen, 'Compare', /^1, Claude Sonnet 5, Anthropic, \$/],
    ['Prices', PricesScreen, 'Prices', /^Claude Sonnet 5, Anthropic · reads up to 1M tokens, /],
    ['Learn', LearnScreen, 'Learn', null],
    ['PromptSpend It', ReceiptScreen, 'PromptSpend It', null],
  ])('%s has one title and leads with its answer', async (_name, Screen, title, answer) => {
    const view = await render(inApp(Screen));
    expect(view.getByRole('header', { name: title })).toBeTruthy();
    if (answer) expect(view.getAllByLabelText(answer).length).toBeGreaterThan(0);
  });

  test.each([
    ['settings', 'Settings', 'How prices are checked'],
    ['alerts', 'Price alerts', 'Email alert controls'],
    ['privacy', 'Privacy', 'Read the privacy policy'],
    ['checks', 'How prices are checked', 'The company’s own page'],
    ['developers', 'For developers', 'MCP server'],
  ])('the %s settings page opens with a way back', async (name, title, words) => {
    mockParams = { view: name };
    const view = await render(inApp(PricesScreen));
    expect(view.getByRole('header', { name: title })).toBeTruthy();
    expect(view.getByText(words)).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Back'));
    expect(mockNavigate).toHaveBeenCalledWith(name === 'settings' ? '/home' : '/data?view=settings');
  });

  test('a settings page nobody has opens Prices instead', async () => {
    mockParams = { view: 'nothing-here' };
    expect((await render(inApp(PricesScreen))).getByRole('header', { name: 'Prices' })).toBeTruthy();
  });

  test('Estimate keeps optional cost settings behind one line that says how they stand', async () => {
    const view = await render(inApp(EstimateScreen));
    const options = view.getByLabelText('Options. Caching off · Batch off');
    expect(view.queryByText('Reuse the conversation so far?')).toBeNull();
    await fireEvent.press(options);
    expect(view.getByText('Reuse the conversation so far?')).toBeTruthy();
    expect(view.getByText('Is the system prompt shared across conversations?')).toBeTruthy();
    expect(view.getByRole('radio', { name: 'Within 24 hours (batch)' })).toBeTruthy();
    expect(view.getByLabelText('Reasoning-token multiplier')).toBeTruthy();
  });

  const renderHome = () => render(inApp(HomeScreen));

  test('a tablet keeps every page at the same margins', async () => {
    const size = { fontScale: 1, height: 1024, scale: 2, width: 1366 };
    await act(async () => Dimensions.set({ screen: size, window: size }));
    try {
      for (const [Screen, id] of [
        [HomeScreen, 'home-scroll-view'],
        [EstimateScreen, 'estimate-scroll-view'],
        [CompareScreen, 'compare-scroll-view'],
        [PricesScreen, 'prices-scroll-view'],
        [LearnScreen, 'learn-scroll-view'],
      ] as const) {
        const view = await render(inApp(Screen, 1366, 1024));
        const page = StyleSheet.flatten(view.getByTestId(id).props.contentContainerStyle);
        expect(page).toMatchObject({ paddingLeft: 32 });
        // Nothing narrower than the page, or centered in it.
        expect(page.maxWidth).toBeUndefined();
        expect(page.alignSelf).toBeUndefined();
        await cleanup();
      }
    } finally {
      const phone = { fontScale: 2, height: 1334, scale: 2, width: 750 };
      await act(async () => Dimensions.set({ screen: phone, window: phone }));
    }
  });

  /** Six models: the one in use, a cheaper one from the same company, and four rivals. */
  const crowded = (comparisonIds: string[]) => {
    const priced = (id: string, providerId: string, input: number) => ({
      ...PRICING.models[0]!,
      displayName: id,
      id,
      pricing: { input, output: input * 5 },
      providerId,
    });
    const models = [
      priced('Mine', 'anthropic', 3),
      priced('Sibling', 'anthropic', 0.4),
      priced('Rival', 'other', 0.6),
      priced('Third', 'other', 2),
      priced('Fourth', 'other', 4),
      priced('Fifth', 'other', 5),
    ];
    const state = launchState();
    return {
      ...state,
      catalogResult: {
        ...state.catalogResult,
        catalog: new Catalog({
          ...PRICING,
          models,
          providers: [...PRICING.providers, { country: 'US', id: 'other', name: 'Other' }],
        }),
      },
      comparisonIds,
      selectedId: 'Mine',
      setComparisonIds: jest.fn(),
    };
  };

  test('Home and Estimate name the same biggest saving, for the same amount', async () => {
    mockLaunchState.mockReturnValue(crowded(['Mine', 'Rival', 'Third', 'Fourth']));
    const home = await renderHome();
    const first = home.getByText(/ a month less with Sibling$/).children.join('');
    const amount = /^\$[\d.,]+/.exec(first)![0];
    await cleanup();
    const estimate = await render(inApp(EstimateScreen));
    expect(estimate.getByText(`Up to ${amount} a month. Biggest saving first.`)).toBeTruthy();
    await fireEvent.press(estimate.getByTestId('savings-playbook'));
    expect(estimate.getByLabelText(`Switch to Sibling, saves ${amount} a month`)).toBeTruthy();
  });

  test('Compare asks which model to replace, and never offers the ones just asked for', async () => {
    const state = crowded(['Mine', 'Rival', 'Third', 'Fourth']);
    mockLaunchState.mockReturnValue(state);
    mockParams = { swap: 'Mine,Sibling' };
    const view = await render(inApp(CompareScreen));
    expect(view.getByText('Replace which model?')).toBeTruthy();
    const places = view.getAllByHintText('Puts Sibling in its place');
    expect(places).toHaveLength(3);
    await fireEvent.press(places[0]!);
    expect(state.setComparisonIds).toHaveBeenCalledWith(['Mine', 'Sibling', 'Third', 'Fourth']);
    expect(mockSetParams).toHaveBeenCalledWith({ swap: undefined });
  });

  test('Compare asks once for each model that does not fit, and canceling changes nothing', async () => {
    const state = crowded(['Fifth', 'Rival', 'Third', 'Fourth']);
    mockLaunchState.mockReturnValue(state);
    mockParams = { swap: 'Mine,Sibling' };
    const view = await render(inApp(CompareScreen));
    await fireEvent.press(view.getAllByHintText('Puts Mine in its place')[0]!);
    expect(mockSetParams).not.toHaveBeenCalled();
    mockLaunchState.mockReturnValue({ ...state, comparisonIds: ['Mine', 'Rival', 'Third', 'Fourth'] });
    await view.rerender(inApp(CompareScreen));
    expect(view.getAllByHintText('Puts Sibling in its place')).toHaveLength(3);
    state.setComparisonIds.mockClear();
    await fireEvent.press(view.getByText('Cancel'));
    expect(state.setComparisonIds).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ swap: undefined });
  });

  test('Home waits for local hydration rather than claiming saved data is empty', async () => {
    mockLaunchState.mockReturnValue({ ...launchState(), hydrated: false });
    const view = await renderHome();
    expect(view.getByText('Loading saved estimates…')).toBeTruthy();
    expect(view.getByText('Loading watched models…')).toBeTruthy();
    expect(view.queryByText(/^Tap Save on an estimate/)).toBeNull();
    expect(view.queryByText(/^Tap the bookmark on any model/)).toBeNull();
  });

  test('Home distinguishes quarantined storage from genuinely empty collections', async () => {
    mockLaunchState.mockReturnValue({
      ...launchState(),
      persistenceBlocked: true,
      persistenceNotice: 'Local data needs recovery. The original data has not been overwritten.',
    });
    const view = await renderHome();
    expect(view.getByText(/^Your saved estimates are protected until storage is working again/)).toBeTruthy();
    expect(view.getByText('The models you watch are protected until storage is working again.')).toBeTruthy();
    expect(view.queryByText(/^Tap Save on an estimate/)).toBeNull();
    expect(view.queryByText(/^Tap the bookmark on any model/)).toBeNull();
  });

  test('Home preserves watched-model count when pricing is unavailable', async () => {
    mockLaunchState.mockReturnValue({
      ...launchState(),
      favorites: ['claude-sonnet-5', 'unavailable-model'],
      catalogResult: null,
      catalogError: 'Reconnect to validate prices.',
    });
    const view = await renderHome();
    expect(view.getByText(/^2 watched models saved\./)).toBeTruthy();
    expect(view.queryByText(/^Tap the bookmark on any model/)).toBeNull();
  });

  test('Home can reveal the seventh watched model and collapse again', async () => {
    const models = Array.from({ length: 7 }, (_, index) => ({
      ...PRICING.models[0],
      id: `watched-${index + 1}`,
      displayName: `Watched model ${index + 1}`,
    }));
    const state = launchState();
    mockLaunchState.mockReturnValue({
      ...state,
      favorites: models.map((model) => model.id),
      selectedId: models[0].id,
      comparisonIds: [models[0].id],
      catalogResult: { ...state.catalogResult, catalog: new Catalog({ ...PRICING, models }) },
    });
    const view = await renderHome();
    expect(view.queryByText('Watched model 7')).toBeNull();
    await fireEvent.press(view.getByText('See all'));
    expect(view.getByText('Watched model 7')).toBeTruthy();
    await fireEvent.press(view.getByText('Show fewer'));
    expect(view.queryByText('Watched model 7')).toBeNull();
  });

  test('Home keeps a useful saved scenario visible when its saved date is malformed', async () => {
    const state = launchState();
    mockLaunchState.mockReturnValue({
      ...state,
      savedScenarios: [
        {
          id: 'corrupt-date-only',
          name: 'Preserved estimate',
          savedAt: 'not-a-valid-date',
          selectedId: 'claude-sonnet-5',
          comparisonIds: ['claude-sonnet-5'],
          batchEnabled: false,
          cacheEnabled: false,
          cacheSharePercent: 0,
          pastedFields: [],
          reasoningMultiplier: 1,
          workload: state.workload,
        },
      ],
    });
    const view = await renderHome();
    expect(view.getByText('Preserved estimate')).toBeTruthy();
    expect(view.getByText(/100 a day · date unknown/)).toBeTruthy();
    expect(view.queryByText(/^Tap Save on an estimate/)).toBeNull();
  });

  test('Home names each saved model and marks the ones no longer sold', async () => {
    const state = launchState();
    const saved = (id: string, selectedId: string) => ({
      id,
      name: `Saved ${id}`,
      savedAt: '2026-12-28T12:00:00.000Z',
      selectedId,
      comparisonIds: [selectedId],
      batchEnabled: false,
      cacheEnabled: false,
      cacheSharePercent: 0,
      pastedFields: [],
      reasoningMultiplier: 1,
      workload: state.workload,
    });
    mockLaunchState.mockReturnValue({
      ...state,
      savedScenarios: [saved('kept', 'claude-sonnet-5'), saved('gone', 'gpt-that-was')],
    });
    const view = await renderHome();
    const name = state.catalogResult.catalog.get('claude-sonnet-5')!.displayName;
    expect(view.getByText(new RegExp(`^${name} · 100 a day · `))).toBeTruthy();
    expect(view.getByText(/^gpt-that-was · /)).toBeTruthy();
    expect(view.getAllByText('Model retired')).toHaveLength(1);
  });

  test('the home-screen widget opens the saved estimate it shows, and Home when that one is gone', async () => {
    const restoreScenario = jest.fn();
    const kept = { ...launchState(), id: 'kept', name: 'Kept', savedAt: '2026-08-16T12:00:00.000Z' };
    mockLaunchState.mockReturnValue({ ...launchState(), restoreScenario, savedScenarios: [kept] });
    mockParams = { estimate: 'kept' };
    await renderHome();
    expect(restoreScenario).toHaveBeenCalledWith(kept);
    expect(mockSetParams).toHaveBeenCalledWith({ estimate: undefined });
    expect(mockNavigate).toHaveBeenCalledWith('/estimate');

    restoreScenario.mockClear();
    mockNavigate.mockClear();
    mockParams = { estimate: 'deleted-since' };
    await renderHome();
    expect(restoreScenario).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('a full list asks before a save removes the oldest scenario', async () => {
    const state = launchState();
    const saveScenario = jest.fn(async () => null);
    const savedScenarios = Array.from({ length: 50 }, (_, index) => ({
      id: `s${index}`,
      name: `Scenario ${index}`,
      savedAt: '2026-12-28T12:00:00.000Z',
      selectedId: 'claude-sonnet-5',
      comparisonIds: [],
      batchEnabled: false,
      cacheEnabled: false,
      cacheSharePercent: 0,
      pastedFields: [],
      reasoningMultiplier: 1,
      workload: state.workload,
    }));
    mockLaunchState.mockReturnValue({ ...state, saveScenario, savedScenarios });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const press = async (label: string) => {
      const buttons = alert.mock.calls.at(-1)![2]!;
      await act(async () => buttons.find((button) => button.text === label)!.onPress!());
    };
    const view = await renderHome();

    await fireEvent.press(view.getByText('Save'));
    expect(alert.mock.calls[0]![0]).toBe('You have 50 saved scenarios');
    expect(alert.mock.calls[0]![1]).toBe('Saving this one will remove “Scenario 49”.');
    await press('Cancel');
    expect(saveScenario).not.toHaveBeenCalled();

    expect(view.queryByText('Scenario 49')).toBeNull();
    await fireEvent.press(view.getByText('Save'));
    await press('Choose what to remove');
    expect(saveScenario).not.toHaveBeenCalled();
    expect(view.getByText('Scenario 49')).toBeTruthy();

    await fireEvent.press(view.getByText('Save'));
    await press('Replace oldest');
    // The month's cost is kept with it, so the list can say when a price has moved.
    expect(saveScenario).toHaveBeenCalledWith(expect.any(String), expect.any(Object), {
      replaceOldest: true,
      savedMonthly: expect.any(Number),
    });
    alert.mockRestore();
  });
});
