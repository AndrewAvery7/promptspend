import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen } from '@testing-library/react-native';
import { Keyboard, Platform, StyleSheet, Text } from 'react-native';

import { AboveKeyboard } from '../AboveKeyboard';

const real = Platform.OS;
afterEach(() => {
  Platform.OS = real;
  jest.restoreAllMocks();
});

test.each(['ios', 'android'] as const)('makes room for the keyboard on %s', async (os) => {
  Platform.OS = os;
  const heard: Record<string, (event: unknown) => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: () => void) => {
    heard[name] = listener;
    return { remove: () => undefined };
  }) as never);
  await render(
    <AboveKeyboard testID="room">
      <Text>field</Text>
    </AboveKeyboard>,
  );
  const room = () => screen.getByTestId('room');
  await act(async () => {
    room().props.onLayout({
      persist: () => undefined,
      nativeEvent: { layout: { x: 0, y: 40, width: 400, height: 760 } },
    });
  });
  const shows = heard.keyboardDidShow ?? heard.keyboardWillShow;
  await act(async () => {
    shows!({
      duration: 0,
      easing: 'keyboard',
      endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 },
    });
  });
  expect(StyleSheet.flatten(room().props.style).paddingBottom).toBe(300);
});

test('every screen with a field to type in makes that room', () => {
  const app = join(__dirname, '../../app');
  for (const file of readdirSync(app).filter((name) => name.endsWith('.tsx'))) {
    const source = readFileSync(join(app, file), 'utf8');
    if (source.includes('keyboardShouldPersistTaps')) expect(source).toContain('<AboveKeyboard>');
  }
});
