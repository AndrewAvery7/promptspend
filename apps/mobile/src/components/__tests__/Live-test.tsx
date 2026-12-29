import { act, render } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native';

import { LiveText, LiveView, spokenText, TOTAL_AFTER_MS, useAnnounceTotal } from '../Live';

const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
const original = Platform.OS;
const on = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  say.mockClear();
});
afterEach(() => {
  jest.useRealTimers();
  on(original);
});

test('says an error on an iPhone, where the live region is ignored', async () => {
  on('ios');
  const screen = await render(<LiveText urgent>Enter a number between 1 and 5.</LiveText>);
  await wait(1000);
  expect(say.mock.calls).toEqual([['Enter a number between 1 and 5.']]);
  await screen.rerender(<LiveText urgent>Enter a number between 1 and 5.</LiveText>);
  await wait(1000);
  expect(say).toHaveBeenCalledTimes(1);
});

test('leaves Android to its live region, so nothing is said twice', async () => {
  on('android');
  const screen = await render(<LiveText>Saved</LiveText>);
  await wait(1000);
  expect(say).not.toHaveBeenCalled();
  expect(screen.getByText('Saved').props.accessibilityLiveRegion).toBe('polite');
});

test('a count is silent when it appears and is said when it changes', async () => {
  on('ios');
  const screen = await render(<LiveText quiet>{1} selected</LiveText>);
  await wait(1000);
  expect(say).not.toHaveBeenCalled();
  await screen.rerender(<LiveText quiet>{2} selected</LiveText>);
  await wait(1000);
  expect(say.mock.calls).toEqual([['2 selected']]);
});

test('reads the words of a card and not its buttons', async () => {
  const card = (
    <View>
      <Text>
        {3} deleted · {'My scenario'}
      </Text>
      <Text>Sentence two.</Text>
      <Pressable accessibilityRole="button">
        <Text>Undo</Text>
      </Pressable>
    </View>
  );
  expect(spokenText(card)).toBe('3 deleted · My scenario Sentence two.');
  on('ios');
  await render(<LiveView>{card}</LiveView>);
  await wait(1000);
  expect(say.mock.calls).toEqual([['3 deleted · My scenario Sentence two.']]);
});

test.each(['ios', 'android'])('says the new total once, after typing stops (%s)', async (platform) => {
  on(platform);
  function Total({ active = true, text }: { active?: boolean; text: string | null }) {
    useAnnounceTotal(text, active);
    return null;
  }
  const screen = await render(<Total text={null} />);
  await screen.rerender(<Total text="$1 per month" />);
  await wait(TOTAL_AFTER_MS);
  expect(say).not.toHaveBeenCalled();
  for (const amount of [2, 25, 250]) {
    await screen.rerender(<Total text={`$${amount} per month`} />);
    await wait(300);
  }
  expect(say).not.toHaveBeenCalled();
  await wait(TOTAL_AFTER_MS);
  expect(say.mock.calls).toEqual([['$250 per month']]);
  await screen.rerender(<Total active={false} text="$9 per month" />);
  await wait(TOTAL_AFTER_MS);
  expect(say).toHaveBeenCalledTimes(1);
});
