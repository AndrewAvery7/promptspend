import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { Platform } from 'react-native';

import { redirectSystemPath } from '@/app/+native-intent';
import { takeSharedText } from '@/lib/sharedText';

jest.mock('expo-sharing', () => ({ clearSharedPayloads: jest.fn(), getSharedPayloads: jest.fn() }));
const payloads = jest.mocked(getSharedPayloads);
const share = (...items: { shareType: string; value: string }[]) =>
  payloads.mockReturnValue(items.map((item) => ({ mimeType: 'text/plain', ...item })) as never);

beforeEach(() => jest.clearAllMocks());

test('shared text is read once and the phone’s copy deleted before it is used', () => {
  share({ shareType: 'text', value: ' Summarize this ' });
  expect(takeSharedText()).toBe('Summarize this');
  expect(clearSharedPayloads).toHaveBeenCalledTimes(1);
});

test('anything that is not text is deleted and ignored', () => {
  share({ shareType: 'image', value: 'file:///photo.png' });
  expect(takeSharedText()).toBeNull();
  expect(clearSharedPayloads).toHaveBeenCalledTimes(1);
});

test('nothing shared, a failing phone and the web all give nothing', () => {
  share();
  expect(takeSharedText()).toBeNull();
  payloads.mockImplementation(() => {
    throw new Error('no native module');
  });
  expect(takeSharedText()).toBeNull();
  const web = jest.replaceProperty(Platform, 'OS', 'web' as never);
  share({ shareType: 'text', value: 'x' });
  expect(takeSharedText()).toBeNull();
  web.restore();
});

test.each(['promptspend://expo-sharing', 'expo-sharing', '/expo-sharing'])(
  '%s opens Estimate, ready for text',
  (path) => {
    expect(redirectSystemPath({ initial: true, path })).toBe('/estimate?paste=1');
  },
);

test('other addresses keep their own page', () => {
  expect(redirectSystemPath({ initial: true, path: '/compare?models=expo-sharing' })).toBe(
    '/compare?models=expo-sharing',
  );
});
