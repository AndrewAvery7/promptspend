import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Catalog, EXAMPLE_WORKLOADS, priceModel, type Model } from '@promptspend/core';

import worked from '../../../../../packages/core/src/engine/worked-bills.json';
import { loadMobileCatalog } from '@/data/catalog';
import { suggestScenarioName } from '@/lib/scenarioName';
import { readSharedScenario } from '@/lib/sharedScenarioLink';
import {
  LaunchStateProvider,
  SCENARIO_PRESETS,
  STORAGE_KEY,
  useLaunchState,
  type WorkloadState,
} from '@/state/useLaunchState';
import { priceScenario, savedScenarioCost } from '@/state/useScenarioPricing';

jest.mock('@/data/catalog', () => ({
  ...jest.requireActual('@/data/catalog'),
  loadMobileCatalog: jest.fn(),
  readSavedCatalog: jest.fn(async () => null),
}));
const provider = (id: string) => ({ id, name: id, country: 'US' });
jest.mocked(loadMobileCatalog).mockResolvedValue({
  catalog: new Catalog({
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    providers: [provider('anthropic'), provider('openai')],
    models: worked.models as Model[],
  }),
  refreshedAt: new Date(),
  source: 'network',
  warning: null,
});

let app: { readonly launch: ReturnType<typeof useLaunchState> };
function Probe() {
  const launch = useLaunchState();
  useEffect(() => {
    app = { launch };
  });
  return null;
}
const open = async () => {
  const screen = await render(
    <LaunchStateProvider>
      <Probe />
    </LaunchStateProvider>,
  );
  await waitFor(() => expect(app.launch.hydrated && app.launch.catalogResult).toBeTruthy());
  return screen;
};
const asOf = new Date(worked.asOf);
const read = (search: string) =>
  readSharedScenario(Object.fromEntries(new URLSearchParams(search)))!.scenario;

beforeEach(() => AsyncStorage.clear());

/** The website's side of the same three examples is src/lib/mobile/sameResults.test.ts. */
test.each(worked.examples)('the app gives the website bill: $name', async ({ link, perMonth }) => {
  const screen = await open();
  await act(async () => app.launch.applySharedScenario(read(link)));
  const model = worked.models.find(({ id }) => id === app.launch.selectedId) as Model;
  const bill = () => priceScenario(model, app.launch, asOf).scaled.perMonth;
  expect(bill()).toBeCloseTo(perMonth, 6);

  // Saved, and still there after the app is closed and opened again.
  let saved: Awaited<ReturnType<typeof app.launch.saveScenario>>;
  await act(async () => {
    saved = await app.launch.saveScenario('Worked example', app.launch.workload);
  });
  expect(savedScenarioCost(saved!, model, asOf)).toBeCloseTo(perMonth, 6);
  await waitFor(async () => expect(await AsyncStorage.getItem(STORAGE_KEY)).toContain('Worked example'));
  await screen.unmount();
  await open();
  expect(savedScenarioCost(app.launch.savedScenarios[0]!, model, asOf)).toBeCloseTo(perMonth, 6);
});

/** "Coding assistant" as the app had it until December 30, 2026: $20 a user, 300 users. */
const OLD_CODING: WorkloadState = {
  conversationsPerDay: 900,
  monthlyActiveUsers: 300,
  outputTokens: 1800,
  revenuePerUserPerMonth: 20,
  systemTokens: 1600,
  turns: 5,
  userTokens: 1400,
};

test('has the website’s examples, by name and by number', () => {
  expect(Object.fromEntries(SCENARIO_PRESETS.map(({ id, ...rest }) => [id, rest]))).toEqual(
    Object.fromEntries(
      Object.entries(EXAMPLE_WORKLOADS).map(([id, { conversationsPerDay, label, workload }]) => [
        id,
        { label, workload: { ...workload, conversationsPerDay } },
      ]),
    ),
  );
});

test.each(SCENARIO_PRESETS)('$label comes to the website’s bill', async (example) => {
  await open();
  await act(async () => app.launch.setWorkload(OLD_CODING));
  await act(async () => app.launch.applyPreset(example));
  // Who uses it and what they pay were never part of the example on the website.
  expect(app.launch.workload).toMatchObject({ monthlyActiveUsers: 300, revenuePerUserPerMonth: 20 });
  const model = worked.models[0] as Model;
  const { workload, conversationsPerDay } = EXAMPLE_WORKLOADS[example.id];
  const site = priceModel(
    model,
    workload,
    { conversationsPerDay, monthlyActiveUsers: 1, revenuePerUserPerMonth: 0 },
    { asOf },
  );
  expect(priceScenario(model, app.launch, asOf).scaled.perMonth).toBeCloseTo(site.scaled.perMonth, 6);
});

test('the numbers the app opens with are the first example, and a save is named after it', async () => {
  await open();
  expect(app.launch.workload).toMatchObject(SCENARIO_PRESETS[0]!.workload);
  expect(suggestScenarioName(app.launch.workload, 'Alpha 1', [])).toBe('Support chatbot');
});

test('an estimate saved from an old example, or shared from one, keeps its numbers', async () => {
  const screen = await open();
  await act(async () => app.launch.setWorkload(OLD_CODING));
  await act(async () => {
    await app.launch.saveScenario('Coding assistant', OLD_CODING);
  });
  await waitFor(async () => expect(await AsyncStorage.getItem(STORAGE_KEY)).toContain('Coding assistant'));
  await screen.unmount();
  await open();
  await act(async () => app.launch.applyPreset(SCENARIO_PRESETS[0]!));
  await act(async () => app.launch.restoreScenario(app.launch.savedScenarios[0]!));
  expect(app.launch.savedScenarios[0]!.workload).toEqual(OLD_CODING);
  expect(app.launch.workload).toEqual(OLD_CODING);

  await act(async () => app.launch.applySharedScenario(read('sys=1600&usr=1400&out=1800&t=5&cpd=900')));
  expect(app.launch.workload).toMatchObject({
    conversationsPerDay: 900,
    outputTokens: 1800,
    systemTokens: 1600,
    turns: 5,
    userTokens: 1400,
  });
});
