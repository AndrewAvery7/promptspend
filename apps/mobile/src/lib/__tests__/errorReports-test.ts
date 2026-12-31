import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import {
  describeError,
  ERROR_SCREEN_AFTER_MS,
  noteScreen,
  onLateError,
  reportCrashes,
  reportError,
  resetErrorReportsForTests,
  withoutMessage,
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

describe('an error nothing caught, late on Android', () => {
  const holder = globalThis as { ErrorUtils?: unknown };
  const original = holder.ErrorUtils;
  const before = jest.fn();
  const show = jest.fn();
  let handler: (error: unknown, fatal?: boolean) => void;
  let now = 0;

  beforeEach(() => {
    before.mockReset();
    show.mockReset();
    handler = before;
    now = 1_000;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    holder.ErrorUtils = {
      getGlobalHandler: () => handler,
      setGlobalHandler: (next: typeof handler) => (handler = next),
    };
    reportCrashes();
  });
  afterEach(() => {
    holder.ErrorUtils = original;
    jest.mocked(performance.now).mockRestore();
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  test('shows the error screen, and Android never gets the error it would answer with a blank screen', async () => {
    onLateError(show);
    now += ERROR_SCREEN_AFTER_MS;
    const error = failure();
    handler(error, true);
    await settle();
    expect(show).toHaveBeenCalledWith(error);
    expect(before).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ kind: 'screen' });
  });

  test('a second error while the error screen is up does not blank it', async () => {
    const stop = onLateError(show);
    now += ERROR_SCREEN_AFTER_MS;
    stop();
    handler(failure(), true);
    await settle();
    expect(show).not.toHaveBeenCalled();
    expect(before).not.toHaveBeenCalled();
  });

  test('earlier, and before any screen, the update system still gets it, to leave a broken update', async () => {
    now += 60_000;
    handler(failure(), true);
    await settle();
    expect(before).toHaveBeenCalledTimes(1);
    onLateError(show);
    now += ERROR_SCREEN_AFTER_MS - 1;
    handler(failure(), true);
    await settle();
    expect(before).toHaveBeenCalledTimes(2);
    expect(show).not.toHaveBeenCalled();
  });

  test('on iPhone the app still closes, as before', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    onLateError(show);
    now += 60_000;
    handler(failure(), true);
    await settle();
    expect(before).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();
  });

  test('something thrown that is not an error still shows the screen', () => {
    onLateError(show);
    now += ERROR_SCREEN_AFTER_MS;
    handler('text', true);
    expect(show).toHaveBeenCalledWith(expect.any(Error));
  });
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
    const [closing, fatal] = before.mock.lastCall!;
    expect(fatal).toBe(true);
    expect(String(closing)).toBe('TypeError: on home at 1:48213');
  } finally {
    holder.ErrorUtils = original;
  }
});

test('the error that closes the app names the place in the code, never what was typed', () => {
  noteScreen('/estimate');
  const lines = `${SECRET}\n    at secret (address at pasted.txt:9:9)`;
  const typed = Object.assign(new SyntaxError(lines), {
    cause: new Error(SECRET),
    stack: `SyntaxError: ${lines}\n    at parse (native)\n    at render (address at /data/user/0/app/files/1f.bundle:1:48213)\n    at anonymous (address at index.android.bundle:1:77)`,
  });
  const safe = withoutMessage(typed);
  expect(safe.stack).toBe(
    'SyntaxError: on estimate at 9:9\n    at render (address at bundle:1:48213)\n    at anonymous (address at bundle:1:77)',
  );
  expect(safe.cause).toBeUndefined();
  expect(JSON.stringify([safe.name, safe.message, safe.stack])).not.toMatch(/secret|private|pasted/);
  expect(withoutMessage(SECRET).message).toBe('on estimate at unknown');
});
