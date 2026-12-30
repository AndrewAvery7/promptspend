import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render } from '@testing-library/react-native';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { OldPricesBar } from '@/components/OldPrices';
import { Screen } from '@/components/Screen';
import { Sheet } from '@/components/Sheet';
import { OldPricesDay } from '@/state/oldPrices';

const mockRefresh = jest.fn();
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});
jest.mock('@/state/useLaunchState', () => ({
  useLaunchState: () => ({ catalogResult: null, refreshCatalog: mockRefresh, refreshing: false }),
}));
jest.mock('@/components/WebDocumentHead', () => ({ WebDocumentHead: () => null }));

const WORDS = /^Prices last checked .*\. Connect to update\.$/;
const page = (day: string | null, own?: string | null) => (
  <OldPricesDay.Provider value={day}>
    <Screen description="" header={<Text>Home</Text>} oldPricesDay={own} testID="page" title="Home">
      <Text>A price</Text>
    </Screen>
  </OldPricesDay.Provider>
);

test('a page says how old its prices are, above what scrolls, with a way to try again', async () => {
  const view = await render(page('2026-08-12'));
  expect(view.getByText(WORDS)).toBeTruthy();
  let parent = view.getByTestId('old-prices').parent;
  while (parent) {
    expect(parent.type).not.toBe(ScrollView);
    expect(parent.props.testID).not.toBe('page');
    parent = parent.parent;
  }
  await fireEvent.press(view.getByRole('button', { name: 'Check for newer prices' }));
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});

test('a page says nothing while prices are new, and a page with its own prices goes by their day', async () => {
  const view = await render(page(null));
  expect(view.queryByText(WORDS)).toBeNull();
  await view.rerender(page('2026-08-12', null));
  expect(view.queryByText(WORDS)).toBeNull();
  await view.rerender(page(null, '2026-08-12'));
  expect(view.getByText(WORDS)).toBeTruthy();
});

test('the words wrap at large text instead of being cut', async () => {
  const view = await render(<OldPricesBar day="2026-08-12" />);
  const words = view.getByText(WORDS);
  expect(words.props.numberOfLines).toBeUndefined();
  expect(StyleSheet.flatten(words.props.style).flex).toBe(1);
});

test('a sheet with prices covers the page’s line, so it carries its own', async () => {
  const sheet = (prices: boolean) => (
    <OldPricesDay.Provider value="2026-08-12">
      <Sheet onClose={jest.fn()} prices={prices} title="Behind this cost" visible>
        <Text>$41</Text>
      </Sheet>
    </OldPricesDay.Provider>
  );
  const view = await render(sheet(true));
  expect(view.getByText(WORDS)).toBeTruthy();
  await view.rerender(sheet(false));
  expect(view.queryByText(WORDS)).toBeNull();
});

test('every sheet in a file that prints prices asks for that line', () => {
  const folder = join(__dirname, '..');
  const missing = readdirSync(folder)
    .filter((name) => name.endsWith('.tsx'))
    .map((name) => [name, readFileSync(join(folder, name), 'utf8')] as const)
    .filter(([, source]) => /format(Money|Rate|RateColumn|Gap)\(/.test(source))
    .flatMap(([name, source]) =>
      (source.match(/<Sheet\n?[\s\S]*?title=/g) ?? [])
        .filter((tag) => !/\sprices\s/.test(tag))
        .map(() => name),
    );
  expect(missing).toEqual([]);
});
