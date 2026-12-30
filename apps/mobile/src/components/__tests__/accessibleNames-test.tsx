import { fireEvent, render } from '@testing-library/react-native';
import { Catalog, compareModels, type PricingCatalog } from '@promptspend/core';
import type { ReactElement } from 'react';

import { ComparisonResult } from '../ComparisonResult';
import { EstimateResult } from '../EstimateResult';
import { ModelDetails } from '../ModelDetails';
import { ModelSheet } from '../ModelSheet';
import { PriceList } from '../PriceList';
import { SectionSwitcher } from '../SectionSwitcher';
import { DEFAULT_WORKLOAD } from '@/state/useLaunchState';

jest.mock('@/components/PriceHistoryBlock', () => ({ PriceHistoryBlock: () => null }));
jest.mock('@/state/useLaunchState', () => ({
  ...jest.requireActual('@/state/useLaunchState'),
  useLaunchState: () => ({ comparisonIds: ['Alpha 1'], favorites: ['Alpha 1'] }),
}));

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) };
});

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
    pricing: { input: 1 + index, output: 2 + index },
    tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-31' },
  })),
} as PricingCatalog);
const [first] = catalog.primaryModels;
const rows = compareModels(catalog.primaryModels, DEFAULT_WORKLOAD, DEFAULT_WORKLOAD);
const nothing = jest.fn();
const asOf = new Date('2026-08-31T12:00:00Z');

interface Node {
  children?: (Node | string)[] | null;
  props: Record<string, unknown>;
}

/** Every separate piece of text inside a node, in reading order. */
const texts = (node: Node | string): string[] =>
  typeof node === 'string' ? [node] : (node.children ?? []).flatMap(texts);
const plain = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Buttons whose spoken name does not begin with the first words shown on them. */
function mismatches(node: Node | string | null): string[] {
  if (!node || typeof node === 'string') return [];
  const { accessibilityLabel: name, accessibilityRole: role } = node.props;
  const shown = plain(texts(node).find((text) => plain(text)) ?? '');
  const wrong =
    ['button', 'link'].includes(String(role)) &&
    typeof name === 'string' &&
    shown.length > 1 &&
    !plain(name).toLowerCase().startsWith(shown.toLowerCase());
  return [...(wrong ? [`"${shown}" is named "${name}"`] : []), ...(node.children ?? []).flatMap(mismatches)];
}

const parts: [string, ReactElement][] = [
  ['Estimate result', <EstimateResult {...rows[0]} key="e" />],
  ['Comparison result', <ComparisonResult catalog={catalog} key="c" rows={rows} />],
  ...(
    [
      ['single', ['Alpha 1']],
      ['compare', []],
      ['compare', ['Alpha 1']],
    ] as const
  ).map(([kind, ids]): [string, ReactElement] => [
    `Model list, ${kind}, ${ids.length} chosen`,
    <ModelSheet
      asOf={asOf}
      catalog={catalog}
      key={`m${kind}${ids.length}`}
      kind={kind}
      monthlyCost={() => 12}
      onChange={nothing}
      onClose={nothing}
      onSetWatched={nothing}
      selectedIds={ids}
    />,
  ]),
  [
    'Prices',
    <PriceList
      asOf={asOf}
      catalog={catalog}
      key="x"
      onOpen={nothing}
      onToggleWatched={nothing}
      watchedIds={['Alpha 1']}
    />,
  ],
  ['Model details', <ModelDetails asOf={asOf} catalog={catalog} key="d" model={first!} onClose={nothing} />],
  ['Sections', <SectionSwitcher current="text" key="s" />],
];

// Someone using Voice Control says what they see.
test.each(parts)('%s: saying the words on a button presses it', async (_, part) => {
  const screen = await render(part);
  const tree = screen.toJSON() as unknown as Node | Node[];
  const found = [tree].flat().flatMap(mismatches);
  expect(found).toEqual([]);
});

test('each figure is read with its label, as one item', async () => {
  const estimate = await render(<EstimateResult {...rows[0]} />);
  expect(estimate.getByLabelText(/^Per conversation, \$/).props.accessible).toBe(true);
  expect(estimate.getByLabelText(/^\$.* per month, Alpha 1$/).props.accessible).toBe(true);
  const comparison = await render(<ComparisonResult catalog={catalog} rows={rows} />);
  await fireEvent.press(comparison.getByLabelText(/^2, Beta 2, Test, \$.* more than the cheapest$/));
  expect(comparison.getAllByLabelText(/^Per year, \$/)).toHaveLength(1);
});
