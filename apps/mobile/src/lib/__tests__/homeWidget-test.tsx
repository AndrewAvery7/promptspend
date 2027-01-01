import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, waitFor } from '@testing-library/react-native';
import { Catalog, type Model } from '@promptspend/core';
import type { HistoryRow, PriceHistory } from '@promptspend/core/pricing/history';

import worked from '../../../../../packages/core/src/engine/worked-bills.json';
import { HomeWidgetUpdater } from '@/components/HomeWidgetUpdater';
import { loadPriceHistory } from '@/data/priceHistory';
import { homeWidgetData } from '@/lib/homeWidget';
import type { SavedScenario } from '@/state/useLaunchState';

const mockShow = jest.fn();
const mockLaunch = jest.fn();
jest.mock('../../../modules/home-widget', () => ({
  hasHomeWidgets: true,
  showOnHomeWidgets: (data: string) => mockShow(data),
}));
jest.mock('@/data/priceHistory', () => ({ loadPriceHistory: jest.fn() }));
jest.mock('@/state/useLaunchState', () => ({ useLaunchState: () => mockLaunch() }));

const DAY = worked.asOf.slice(0, 10);
const asOf = new Date(`${DAY}T12:00:00Z`);
const daysBefore = (days: number) => new Date(asOf.getTime() - days * 86_400_000).toISOString().slice(0, 10);

const provider = (id: string) => ({ id, name: id, country: 'US' });
const catalog = new Catalog({
  schemaVersion: 2,
  generatedAt: asOf.toISOString(),
  providers: [provider('anthropic'), provider('openai')],
  models: worked.models as Model[],
});

/** The first worked example: $6,687 a month on the website. */
const saved = (id: string, selectedId = 'claude-sonnet-5'): SavedScenario => ({
  batchEnabled: false,
  cacheEnabled: false,
  cacheSharePercent: 0,
  comparisonIds: [],
  id,
  name: `Estimate ${id}`,
  pastedFields: [],
  reasoningMultiplier: 1,
  savedAt: asOf.toISOString(),
  selectedId,
  workload: {
    conversationsPerDay: 2500,
    monthlyActiveUsers: 1000,
    outputTokens: 700,
    revenuePerUserPerMonth: 12,
    systemTokens: 1200,
    turns: 6,
    userTokens: 280,
  },
});

const row = (over: Partial<HistoryRow>): HistoryRow => ({
  date: daysBefore(2),
  commit: 'abc',
  model_id: 'gpt-5.4',
  model_name: 'GPT-5.4',
  provider_id: 'openai',
  provider_name: 'OpenAI',
  change: 'price',
  field: 'input',
  old_value: '3',
  new_value: '2.5',
  unit: 'USD per 1M tokens',
  source: 'vendor',
  source_url: '',
  provider_pricing_url: '',
  ...over,
});
const history = (...rows: Partial<HistoryRow>[]): PriceHistory => ({
  schemaVersion: 1,
  firstDate: '2026-08-01',
  lastDate: DAY,
  rows: rows.map(row),
});
const data = (over: Partial<Parameters<typeof homeWidgetData>[0]> = {}) =>
  homeWidgetData({
    asOf,
    catalog,
    favorites: ['claude-sonnet-5', 'gpt-5.4'],
    history: null,
    savedScenarios: [saved('a'), saved('b')],
    ...over,
  });

test('the small widget shows the newest saved estimate, at the website’s figure', () => {
  expect(data().saved).toEqual({
    name: 'Estimate a',
    cost: '$6,687',
    model: 'Claude Sonnet 5',
    opens: 'promptspend://home?estimate=a',
  });
  // A model that has left the price list has no cost to show.
  expect(data({ savedScenarios: [saved('gone', 'old-model'), saved('b')] }).saved?.name).toBe('Estimate b');
  expect(data({ savedScenarios: [] }).saved).toBeNull();
});

test('the wide widget shows three watched models, and each opens its own page', () => {
  const { watching } = data({
    favorites: ['left-the-list', 'claude-sonnet-5', 'gpt-5.4', 'claude-sonnet-5', 'gpt-5.4'],
  });
  expect(watching).toHaveLength(3);
  expect(watching[1]).toEqual({
    name: 'GPT-5.4',
    price: '$2.50 in · $15.00 out',
    change: '',
    cheaper: false,
    opens: 'promptspend://compare?details=gpt-5-4',
  });
  expect(data({ favorites: [] }).watching).toEqual([]);
});

test.each<[string, Partial<HistoryRow>, string, boolean]>([
  ['a cut', {}, '↓ $0.50', true],
  ['a rise', { old_value: '2', new_value: '2.5' }, '↑ $0.50', false],
  ['a change eight days ago', { date: daysBefore(8) }, '', false],
  ['a correction to our own record', { change: 'correction' }, '', false],
  ['a price recorded for the first time', { old_value: '' }, '', false],
])('an arrow is drawn only for a real change this week: %s', (_, change, words, cheaper) => {
  const [model] = data({ favorites: ['gpt-5.4'], history: history(change) }).watching;
  expect(model).toMatchObject({ change: words, cheaper });
});

describe('handing it over', () => {
  const launch = (over = {}) => ({
    catalogResult: { catalog },
    favorites: ['gpt-5.4'],
    hydrated: true,
    persistenceBlocked: false,
    pricingDay: DAY,
    savedScenarios: [saved('a')],
    ...over,
  });
  beforeEach(() => mockShow.mockClear());

  test('the prices show even when the history cannot be fetched, and only once', async () => {
    jest.mocked(loadPriceHistory).mockRejectedValue(new Error('offline'));
    const state = launch();
    mockLaunch.mockReturnValue(state);
    const screen = await render(<HomeWidgetUpdater />);
    await screen.rerender(<HomeWidgetUpdater />);
    expect(mockShow).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mockShow.mock.calls[0][0]).saved.cost).toBe('$6,687');
  });

  test('the arrow is added when the history arrives', async () => {
    jest.mocked(loadPriceHistory).mockResolvedValue(history({}));
    const state = launch();
    mockLaunch.mockReturnValue(state);
    await render(<HomeWidgetUpdater />);
    await waitFor(() =>
      expect(JSON.parse(mockShow.mock.lastCall?.[0] ?? '{}').watching[0].change).toBe('↓ $0.50'),
    );
  });

  test.each([{ hydrated: false }, { persistenceBlocked: true }, { catalogResult: null }])(
    'nothing is written over a good widget while the app is not ready: %o',
    async (over) => {
      jest.mocked(loadPriceHistory).mockResolvedValue(history({}));
      const state = launch(over);
      mockLaunch.mockReturnValue(state);
      await render(<HomeWidgetUpdater />);
      expect(mockShow).not.toHaveBeenCalled();
    },
  );
});

test('the Android layouts use only what a home-screen widget may draw', () => {
  const folder = join(__dirname, '../../../modules/home-widget/android/src/main/res/layout');
  const files = readdirSync(folder);
  expect(files).toHaveLength(5);
  for (const file of files) {
    const drawn = readFileSync(join(folder, file), 'utf8').match(/<[A-Z]\w+/g) ?? [];
    const allowed = ['<FrameLayout', '<ImageView', '<LinearLayout', '<TextView'];
    expect([file, drawn.filter((name) => !allowed.includes(name))]).toEqual([file, []]);
  }
});
