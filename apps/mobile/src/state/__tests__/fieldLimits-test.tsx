import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Catalog, type PricingCatalog } from '@promptspend/core';

import EstimateScreen from '@/app/estimate';
import { NumericDraftScopeProvider } from '@/components/NumericDraftScope';
import { readSharedScenario } from '@/lib/sharedScenarioLink';
import { DurableLaunchStore } from '@/state/durableLaunchStore';
import { LaunchStateProvider, useLaunchState } from '@/state/useLaunchState';
import { MobileThemeProvider } from '@/theme/useMobileTheme';

// The fields under an open sheet count too.
configure({ defaultIncludeHiddenElements: true });

/**
 * Every number a person can type must survive a save. The fields are found by
 * drawing the real screens, and their limits are the ones the screens pass, so a
 * new field or a raised limit is covered the day it is added. Images and Video
 * save nothing; their own screen tests hold them to that.
 */
interface Field {
  max: number;
  min: number;
  value: number;
}
const mockFields = new Map<string, Field>();
jest.mock('@/components/NumericField', () => {
  const React = jest.requireActual('react');
  const actual = jest.requireActual('@/components/NumericField');
  return {
    ...actual,
    NumericField: (props: { label: string; max: number; min?: number; value: number }) => {
      mockFields.set(props.label, { max: props.max, min: props.min ?? 0, value: props.value });
      return React.createElement(actual.NumericField, props);
    },
  };
});
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ navigate: jest.fn(), setParams: jest.fn() }),
}));
jest.mock('@/components/GuidedTour', () => ({
  TourTarget: ({ children }: { children: unknown }) => children,
  useGuidedTour: () => ({ startTour: jest.fn() }),
}));
jest.mock('@/components/EmailAlertCenter', () => ({ EmailAlertCenter: () => null }));
jest.mock('@/components/WebDocumentHead', () => ({ WebDocumentHead: () => null }));
jest.mock('@/data/catalog', () => ({
  ...jest.requireActual('@/data/catalog'),
  loadMobileCatalog: async () => ({
    catalog: mockCatalog,
    refreshedAt: new Date(),
    source: 'network',
    warning: null,
  }),
  readSavedCatalog: async () => null,
}));

const pricing: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  providers: [{ id: 'test', name: 'Test', country: 'US' }],
  models: [
    {
      id: 'test-one',
      providerId: 'test',
      displayName: 'Test One',
      status: 'current',
      contextWindow: 1_000_000,
      pricing: {
        input: 1,
        output: 2,
        cachedInput: 0.1,
        rateOptions: [{ label: 'Off-peak', when: 'At night.', multiplier: 0.5, applies: 'all' }],
      },
      // Counts every character of the paste below as two tokens.
      tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 0.5 },
      capabilities: { reasoning: true, vision: false },
      provenance: { source: 'vendor', lastVerified: '2026-12-29' },
    },
  ],
};
const mockCatalog = new Catalog(pricing);

// Two dozen saves through the real screen.
jest.setTimeout(120_000);

let app: { readonly launch: ReturnType<typeof useLaunchState> };
function Probe() {
  const launch = useLaunchState();
  useEffect(() => {
    app = { launch };
  });
  return null;
}
const draw = () =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, bottom: 34, left: 0, right: 0 },
      }}
    >
      <MobileThemeProvider>
        <LaunchStateProvider>
          <NumericDraftScopeProvider active>
            <Probe />
            <EstimateScreen />
          </NumericDraftScopeProvider>
        </LaunchStateProvider>
      </MobileThemeProvider>
    </SafeAreaProvider>,
  );
type View = Awaited<ReturnType<typeof draw>>;

/** Draws Estimate with every field in it on screen. */
async function openEstimate(): Promise<View> {
  mockFields.clear();
  const view = await draw();
  await waitFor(() => expect(app.launch.hydrated && mockFields.size).toBeTruthy());
  await fireEvent.press(view.getByText('What if…?'));
  await fireEvent.press(view.getByLabelText(/^Options\. /));
  return view;
}
const type = async (view: View, label: string, value: number) => {
  await fireEvent.changeText(view.getByLabelText(label), String(value));
  await fireEvent(view.getByLabelText(label), 'blur');
};
const press = async (view: View, name: string) => {
  await fireEvent.press(view.getByRole('button', { name }));
  await act(async () => undefined);
};
const onPhone = async () => (await new DurableLaunchStore(AsyncStorage).load()).state.savedScenarios;

const SAVED = /^Saved as /;
/** Typed into the what-if card first, then put into the estimate with its button. */
const WHAT_IF: Record<string, string> = {
  'New conversations per day': 'Conversations per day',
  'New answer length': 'Model response',
  'New turns': 'Turns per conversation',
};
const FIELDS = [
  'System prompt',
  'User message',
  'Model response',
  'Turns per conversation',
  'Conversations per day',
  'Monthly active users',
  'Price per user',
  ...Object.keys(WHAT_IF),
  'Requests sent again',
  'Days used in a month',
  'Work done off-peak',
  'Extra for hidden thinking',
];

beforeEach(() => AsyncStorage.clear());
afterEach(cleanup);

test('every number that can be typed on Estimate is still there after a save, at both ends', async () => {
  const view = await openEstimate();
  expect([...mockFields.keys()].sort()).toEqual([...FIELDS].sort());

  const saves: { label: string; limit: number }[] = [];
  for (const label of FIELDS) {
    const target = WHAT_IF[label] ?? label;
    const before = mockFields.get(target)!;
    const { max, min } = mockFields.get(label)!;
    for (const limit of [min, max]) {
      await type(view, label, limit);
      if (target !== label) await press(view, 'Use these numbers');
      await press(view, 'Save this estimate');
      saves.push({ label, limit });
      expect({ label, limit, saves: (await onPhone()).length }).toEqual({
        label,
        limit,
        saves: saves.length,
      });
      expect(view.getByText(SAVED)).toBeTruthy();
    }
    await type(view, target, before.value);
  }
  await view.unmount();

  // The app is closed and opened again.
  await openEstimate();
  for (const [index, { label, limit }] of [...saves].reverse().entries()) {
    await act(async () => app.launch.restoreScenario(app.launch.savedScenarios[index]!));
    expect({ label, limit: mockFields.get(WHAT_IF[label] ?? label)!.value }).toEqual({ label, limit });
  }
});

test('every other answer on Options is still there after a save', async () => {
  const view = await openEstimate();
  for (const label of ['Reuse the conversation so far?', 'Is the system prompt shared across conversations?'])
    await fireEvent(view.getByLabelText(label), 'valueChange', true);
  await fireEvent(view.getByLabelText('Keep the cache for hours, not minutes'), 'valueChange', true);
  const waits = ['Within 2 hours (background)', 'Within 8 hours (background)', 'Within 24 hours (batch)'];
  const answers = [];
  for (const name of waits) {
    await fireEvent.press(view.getByRole('radio', { name }));
    await press(view, 'Save this estimate');
    answers.push({ ...app.launch.assumptions, batch: app.launch.batchEnabled });
  }
  expect(answers.map(({ backgroundHours, batch }) => [backgroundHours, batch])).toEqual([
    [2, false],
    [8, false],
    [0, true],
  ]);
  const kept = (await onPhone()).reverse();
  expect(kept.map(({ assumptions, batchEnabled }) => ({ ...assumptions, batch: batchEnabled }))).toEqual(
    answers,
  );
  expect(kept[0]!.assumptions).toMatchObject({ cacheReuse: 'both', longCache: true });
});

test('a what-if button never goes past what the fields accept', async () => {
  const view = await openEstimate();
  for (const label of ['Turns per conversation', 'Model response', 'Conversations per day'])
    await type(view, label, mockFields.get(label)!.max);
  for (const button of ['Longer chats', 'Twice the traffic']) {
    await press(view, button);
    for (const label of Object.keys(WHAT_IF))
      expect(mockFields.get(label)!.value).toBeLessThanOrEqual(mockFields.get(label)!.max);
  }
});

test('a shared link opens with the thinking multiplier it was sent with', async () => {
  await openEstimate();
  const { scenario } = readSharedScenario({ m: 'test-one', rsn: '10' })!;
  await act(async () => app.launch.applySharedScenario(scenario));
  expect(mockFields.get('Extra for hidden thinking')!.value).toBe(10);
});

test('an estimate the phone cannot keep is never called saved', async () => {
  const view = await openEstimate();
  await press(view, 'Save this estimate');
  expect(view.getByText(SAVED)).toBeTruthy();

  // The longest paste allowed can count to more tokens than a saved estimate holds.
  await fireEvent.press(view.getAllByText('Paste text')[0]!);
  await fireEvent.changeText(view.getByLabelText('System prompt text'), '漢'.repeat(200_000));
  await press(view, 'Save this estimate');
  await waitFor(() => expect(view.getByText(/^Not saved: /)).toBeTruthy());
  expect(view.queryByText(SAVED)).toBeNull();
  expect(app.launch.savedScenarios).toHaveLength(1);
  expect(await onPhone()).toHaveLength(1);
});
