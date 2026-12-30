import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert, Share, Text } from 'react-native';
import * as ReactNative from 'react-native';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import {
  Catalog,
  compareModels,
  buildEstimateShareText,
  buildComparisonShareText,
  rankRows,
  type PricingCatalog,
} from '@promptspend/core';

import { NumericField } from '@/components/NumericField';
import { NumericDraftScopeProvider } from '@/components/NumericDraftScope';
import { useSaveEstimate } from '@/components/SaveEstimate';
import { ShareSheet } from '@/components/ShareSheet';
import { Button } from '@/components/ui';
import { MobileThemeProvider } from '@/theme/useMobileTheme';
import { DEFAULT_WORKLOAD, LaunchStateProvider, STORAGE_KEY, useLaunchState } from '@/state/useLaunchState';

const mockWrittenCsv = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn() }) }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: { list: () => [] } },
  File: class {
    uri = 'file:///cache/estimate.csv';
    write(text: string) {
      mockWrittenCsv(text);
    }
  },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => 'file:///cache/receipt.png') }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) };
});
jest.mock('@/data/catalog', () => ({
  ...jest.requireActual('@/data/catalog'),
  readSavedCatalog: jest.fn(async () => null),
  loadMobileCatalog: jest.fn(async () => ({
    catalog: mockCatalog,
    source: 'network',
    refreshedAt: new Date(),
    warning: null,
  })),
}));

const pricing: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: '2026-08-31T12:00:00.000Z',
  providers: [{ id: 'test', name: 'Test', country: 'US' }],
  models: ['test-one', 'test-two'].map((id, index) => ({
    id,
    providerId: 'test',
    displayName: id,
    status: 'current',
    contextWindow: 128000,
    pricing: { input: 1 + index, output: 2 + index },
    tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-31' },
  })),
};
const mockCatalog = new Catalog(pricing);

function Workspace() {
  const launch = useLaunchState();
  const rows = compareModels(mockCatalog.primaryModels, launch.workload, launch.workload);
  const first = rows[0]!;
  const [sharing, setSharing] = useState<'comparison' | 'estimate' | null>(null);
  const { bar, save } = useSaveEstimate(first.model, () => undefined);
  return (
    <NumericDraftScopeProvider active>
      <Text>{launch.hydrated && launch.catalogResult ? 'Ready for actions' : 'Loading'}</Text>
      <Text>{launch.persistenceNotice}</Text>
      <NumericField
        accessibilityHint="User prompt tokens"
        label="User tokens"
        min={0}
        max={200000}
        suffix="tokens"
        value={launch.workload.userTokens}
        onChange={(value) => launch.setWorkload((state) => ({ ...state, userTokens: value }))}
      />
      <Button label="Save" onPress={() => void save()} />
      <Button label="Open estimate share" onPress={() => setSharing('estimate')} />
      <Button label="Open comparison share" onPress={() => setSharing('comparison')} />
      <ShareSheet
        asOf={new Date('2026-08-13T12:00:00Z')}
        catalog={mockCatalog}
        compared={rows}
        onClose={() => setSharing(null)}
        rows={sharing === 'estimate' ? rankRows([first]) : rows}
        visible={sharing !== null}
      />
      {bar}
    </NumericDraftScopeProvider>
  );
}

async function openWorkspace() {
  const screen = await render(
    <MobileThemeProvider>
      <LaunchStateProvider>
        <Workspace />
      </LaunchStateProvider>
    </MobileThemeProvider>,
  );
  await waitFor(() => expect(screen.getByText('Ready for actions')).toBeTruthy());
  const input = screen.getByLabelText('User tokens');
  await fireEvent(input, 'focus');
  return { screen, input };
}

describe('numeric edits through real pricing and action components', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockWrittenCsv.mockClear();
    jest.mocked(Sharing.shareAsync).mockClear();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    // Native share-sheet anchor resolution is platform plumbing, not this test's subject.
    jest.spyOn(ReactNative, 'findNodeHandle').mockReturnValue(1);
    jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  // This real-provider integration also pays Jest's cold native module
  // transformation cost under --no-cache; keep its allowance local.
  test('an estimate and a comparison are shared with the latest typed number, without blur', async () => {
    const { screen, input } = await openWorkspace();
    await fireEvent.changeText(input, '900');
    const workload = { ...DEFAULT_WORKLOAD, userTokens: 900 };
    const rows = compareModels(mockCatalog.primaryModels, workload, workload);
    const sent = () => jest.mocked(Share.share).mock.calls.at(-1)?.[0].message;

    await fireEvent.press(screen.getByText('Open estimate share'));
    await fireEvent.press(screen.getByText('Share as text'));
    await waitFor(() => expect(sent()).toBe(buildEstimateShareText(rows[0]!)));

    await fireEvent.press(screen.getByText('Open comparison share'));
    await fireEvent.press(screen.getByText('Share comparison of 2 models as text'));
    await waitFor(() => expect(sent()).toMatch(/\r\n• (Prices checked .+|Price check date unavailable)$/));

    expect(sent()).toContain(buildComparisonShareText(rows));

    await fireEvent.press(screen.getByText('Share a link that opens it'));
    await waitFor(() => expect(sent()).toContain('usr=900'));
  }, 15000);

  test('an unfinished number blocks every way to share', async () => {
    const { screen, input } = await openWorkspace();
    await fireEvent.changeText(input, '');
    await fireEvent.press(screen.getByText('Open comparison share'));
    for (const way of [
      'Share cost card',
      'Share comparison of 2 models as text',
      'Share a link that opens it',
      'Export a spreadsheet (CSV)',
    ]) {
      jest.mocked(Alert.alert).mockClear();
      await fireEvent.press(screen.getByText(way));
      await waitFor(() =>
        expect(Alert.alert).toHaveBeenCalledWith(
          'Sharing is unavailable',
          'Finish entering user tokens before continuing.',
        ),
      );
    }
    expect(Share.share).not.toHaveBeenCalled();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(mockWrittenCsv).not.toHaveBeenCalled();
  });

  test('Save keeps the latest typed number, and an unfinished one cannot save another estimate', async () => {
    const { screen, input } = await openWorkspace();
    await fireEvent.changeText(input, '1234');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(screen.getByText(/^Saved as /)).toBeTruthy());
    const stored = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!);
    expect(stored.savedScenarios).toHaveLength(1);
    expect(stored.savedScenarios[0].workload.userTokens).toBe(1234);

    await fireEvent.changeText(input, 'not a number');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() =>
      expect(screen.getAllByText(/User tokens must be a number/).length).toBeGreaterThan(0),
    );
    expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!).savedScenarios).toHaveLength(1);
  });

  test('the spreadsheet holds the latest figures', async () => {
    const { screen, input } = await openWorkspace();
    await fireEvent.changeText(input, '987');
    await fireEvent.press(screen.getByText('Open comparison share'));
    await fireEvent.press(screen.getByText('Export a spreadsheet (CSV)'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    const workload = { ...DEFAULT_WORKLOAD, userTokens: 987 };
    const rows = compareModels(mockCatalog.primaryModels, workload, workload);
    expect(mockWrittenCsv.mock.calls[0][0]).toContain(rows[0]!.scaled.perConversation.toFixed(6));
  });
});
