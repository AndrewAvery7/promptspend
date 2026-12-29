import { act, render } from '@testing-library/react-native';
import type { HistoryRow, PriceHistory } from '@promptspend/core/pricing/history';

import { forgetPriceHistoryForTests, loadPriceHistory } from '@/data/priceHistory';
import { chartSteps, PriceHistoryBlock } from '../PriceHistoryBlock';

jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

const row = (over: Partial<HistoryRow>): HistoryRow => ({
  date: '2026-08-02',
  commit: 'abc',
  model_id: 'm1',
  model_name: 'One',
  provider_id: 'p',
  provider_name: 'P',
  change: 'listed',
  field: 'input',
  old_value: '',
  new_value: '3',
  unit: 'usd_per_million_tokens',
  source: 'vendor',
  source_url: '',
  provider_pricing_url: '',
  ...over,
});
const history: PriceHistory = {
  schemaVersion: 1,
  firstDate: '2026-08-02',
  lastDate: '2026-12-29',
  rows: [
    row({}),
    row({ field: 'output', new_value: '15' }),
    row({ model_id: 'steady' }),
    row({ date: '2026-08-16', change: 'price', old_value: '3', new_value: '2' }),
    row({ date: '2026-09-01', change: 'price', field: 'cachedInput', old_value: '0.3', new_value: '0.2' }),
    row({ date: '2026-10-01', change: 'correction', field: 'output', old_value: '15', new_value: '10' }),
    row({
      date: '2026-11-01',
      change: 'price',
      field: 'batchDiscount',
      unit: 'multiplier',
      old_value: '0.5',
      new_value: '0.4',
    }),
  ],
};
const answer = (body: unknown, ok = true) =>
  jest.fn(async () => ({ ok, status: ok ? 200 : 503, json: async () => body })) as unknown as typeof fetch;
const realFetch = globalThis.fetch;
const show = async (modelId: string) => {
  const screen = await render(<PriceHistoryBlock modelId={modelId} />);
  await act(async () => undefined);
  return screen;
};

beforeEach(() => forgetPriceHistoryForTests());
afterEach(() => void (globalThis.fetch = realFetch));

test('shows the last three changes, newest first, and tells a correction from a price move', async () => {
  globalThis.fetch = answer(history);
  const screen = await show('m1');
  expect(screen.getByText('Last 3 of 4 changes')).toBeTruthy();
  const lines = screen.getAllByText(/ went from /).map((line) => String(line.props.children));
  expect(lines).toEqual([
    'Nov 1, 2026: Batch discount went from ×0.5 to ×0.4.',
    'Oct 1, 2026: Output went from $15 to $10. PromptSpend corrected its record.',
    'Sep 1, 2026: Cached input went from $0.3 to $0.2.',
  ]);
  expect(screen.getByLabelText('Input price. $3 from Aug 2, 2026, $2 from Aug 16, 2026.')).toBeTruthy();
});

test('says so when a price never moved, and when the model has no record', async () => {
  globalThis.fetch = answer(history);
  expect((await show('steady')).getByText(/^No change recorded since Aug 2, 2026/)).toBeTruthy();
  expect((await show('unknown')).getByText('No history is recorded for this model yet.')).toBeTruthy();
});

test('says when it could not load, and asks again next time', async () => {
  globalThis.fetch = answer(null, false);
  expect((await show('m1')).getByText(/^The price history could not load/)).toBeTruthy();
  await expect(loadPriceHistory(answer({ rows: 'wrong' }))).rejects.toThrow('Not a price history');
  const good = answer(history);
  await loadPriceHistory(good);
  await loadPriceHistory(good);
  expect(good).toHaveBeenCalledTimes(1);
});

test('draws a staircase to scale from zero, reaching the right edge', () => {
  const steps = chartSteps(
    [
      { date: '2026-08-02', value: 4 },
      { date: '2026-08-12', value: 3 },
      { date: '2026-08-12', value: 1 },
    ],
    '2026-08-02',
    '2026-08-22',
  );
  expect(steps.map(({ height }) => height)).toEqual([1, 0.25]);
  expect(steps[0].left).toBe(0);
  expect(steps[1].left).toBeCloseTo(steps[0].width);
  expect(steps[1].left + steps[1].width).toBeCloseTo(1);
  expect(chartSteps([{ date: '2026-08-02', value: 0 }], '2026-08-02', '2026-08-02')).toEqual([]);
});
