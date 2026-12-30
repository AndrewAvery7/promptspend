import * as Updates from 'expo-updates';

import { ensureRolloutGroup } from '../appUpdates';

jest.mock('expo-updates', () => ({
  isEnabled: true,
  getExtraParamsAsync: jest.fn(),
  setExtraParamAsync: jest.fn(() => Promise.resolve()),
}));

const stored = Updates.getExtraParamsAsync as jest.Mock;
const runtime = globalThis as unknown as { __DEV__: boolean };

beforeEach(() => {
  jest.clearAllMocks();
  runtime.__DEV__ = false;
});
afterEach(() => {
  runtime.__DEV__ = true;
});

// Android answers with an empty object, the iPhone with null.
test.each([
  ['Android', {}],
  ['the iPhone', null],
])('draws and keeps a rollout group on the first run on %s', async (_phone, none) => {
  stored.mockResolvedValue(none);
  expect(await ensureRolloutGroup(() => 0.5)).toBe('10');
  expect(Updates.setExtraParamAsync).toHaveBeenCalledWith('rollout-group', '10');
});

test('keeps the group it already has', async () => {
  stored.mockResolvedValue({ 'rollout-group': '7' });
  expect(await ensureRolloutGroup(() => 0.5)).toBe('7');
  expect(Updates.setExtraParamAsync).not.toHaveBeenCalled();
});

test('the tests run without what a phone lacks', () => {
  expect('formatToParts' in Intl.NumberFormat.prototype).toBe(false);
  expect('PluralRules' in Intl).toBe(false);
  expect('toSorted' in Array.prototype).toBe(false);
});
