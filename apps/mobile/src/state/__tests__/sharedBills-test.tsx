import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Catalog, type Model } from '@promptspend/core';

import worked from '../../../../../packages/core/src/engine/worked-bills.json';
import { loadMobileCatalog } from '@/data/catalog';
import { readSharedScenario } from '@/lib/sharedScenarioLink';
import { LaunchStateProvider, STORAGE_KEY, useLaunchState } from '@/state/useLaunchState';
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
