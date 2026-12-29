import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { LaunchStateProvider, PauseLaunchState, useLaunchState } from '../useLaunchState';

jest.mock('@/data/catalog', () => ({
  ...jest.requireActual('@/data/catalog'),
  readSavedCatalog: jest.fn(async () => null),
  loadMobileCatalog: jest.fn(async () => {
    throw new Error('offline');
  }),
}));

test('a hidden tab keeps its numbers, does no work, and catches up when opened', async () => {
  const drawn = jest.fn();
  let setTurns: (turns: number) => void = () => undefined;
  function Keyboard() {
    const { setWorkload } = useLaunchState();
    setTurns = (turns) => setWorkload((current) => ({ ...current, turns }));
    return null;
  }
  function Tab() {
    const { workload } = useLaunchState();
    drawn(workload.turns);
    return <Text>{workload.turns} turns</Text>;
  }
  const tab = <Tab />;
  const app = (paused: boolean) => (
    <LaunchStateProvider>
      <Keyboard />
      <PauseLaunchState paused={paused}>{tab}</PauseLaunchState>
    </LaunchStateProvider>
  );
  const screen = await render(app(false));
  await act(async () => setTurns(7));
  expect(screen.getByText('7 turns')).toBeTruthy();

  await screen.rerender(app(true));
  drawn.mockClear();
  await act(async () => setTurns(8));
  await act(async () => setTurns(9));
  expect(drawn).not.toHaveBeenCalled();
  expect(screen.getByText('7 turns')).toBeTruthy();

  await screen.rerender(app(false));
  expect(screen.getByText('9 turns')).toBeTruthy();
});
