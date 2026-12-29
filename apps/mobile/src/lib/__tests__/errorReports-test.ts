import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import {
  describeError,
  noteScreen,
  reportCrashes,
  reportError,
  resetErrorReportsForTests,
} from '../errorReports';
import * as usageStats from '../usageStats';

jest.mock('expo-updates', () => ({ isEmbeddedLaunch: true, runtimeVersion: '0.2.6', updateId: null }));

const SECRET = 'my private prompt';
const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const dev = globalThis as unknown as { __DEV__: boolean };

function failure(): Error {
  const error = new TypeError(`cannot read ${SECRET}`);
  error.stack = `TypeError: cannot read ${SECRET}\n    at render (address at index.android.bundle:1:48213)\n    at x (y.js:2:3)`;
  return error;
}

beforeEach(() => {
  resetErrorReportsForTests();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  jest.spyOn(usageStats, 'getUsageStatsEnabled').mockResolvedValue(true);
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  dev.__DEV__ = false;
});
afterEach(() => {
  dev.__DEV__ = true;
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('says what failed and where, and nothing that was typed', () => {
  noteScreen('/estimate?m=secret-model');
  const report = describeError(failure(), 'screen');
  expect(report).toEqual({
    app: '0.2.6',
    platform: 'android',
    update: 'store',
    kind: 'screen',
    screen: 'estimate',
    name: 'TypeError',
    at: '1:48213',
  });
});

test('names the running update, and falls back for anything off its lists', () => {
  const id = '0f0e3a52-5b0e-4c55-9d5e-0a1b2c3d4e5f';
  Object.assign(Updates, { isEmbeddedLaunch: false, updateId: id });
  noteScreen('/somewhere-new');
  const odd = new Error(SECRET);
  odd.name = SECRET;
  odd.stack = undefined;
  expect(describeError(odd, 'crash')).toMatchObject({
    update: id,
    screen: 'app',
    name: 'other',
    at: 'unknown',
  });
  expect(describeError(SECRET, 'crash')).toMatchObject({ name: 'other', at: 'unknown' });
  Object.assign(Updates, { isEmbeddedLaunch: true, updateId: null });
});

test('sends one report per problem, and none with usage statistics off', async () => {
  await reportError(failure(), 'screen');
  await reportError(failure(), 'screen');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/v1\/app-error$/);
  expect(JSON.stringify(fetchMock.mock.calls)).not.toContain(SECRET);

  resetErrorReportsForTests();
  jest.mocked(usageStats.getUsageStatsEnabled).mockResolvedValue(false);
  await reportError(failure(), 'screen');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('a report that cannot be sent is not a second error', async () => {
  fetchMock.mockRejectedValue(new Error('offline'));
  await expect(reportError(failure(), 'screen')).resolves.toBeUndefined();
});

test('reports a crash, then lets the app close as before', async () => {
  const before = jest.fn();
  let handler: (error: unknown, fatal?: boolean) => void = before;
  const holder = globalThis as { ErrorUtils?: unknown };
  const original = holder.ErrorUtils;
  holder.ErrorUtils = {
    getGlobalHandler: () => handler,
    setGlobalHandler: (next: typeof handler) => (handler = next),
  };
  try {
    reportCrashes();
    const error = failure();
    handler(error, false);
    expect(before).toHaveBeenCalledWith(error, false);
    expect(fetchMock).not.toHaveBeenCalled();
    handler(error, true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(before).toHaveBeenLastCalledWith(error, true);
  } finally {
    holder.ErrorUtils = original;
  }
});
