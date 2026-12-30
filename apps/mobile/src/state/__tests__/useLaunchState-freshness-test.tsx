import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render } from '@testing-library/react-native';
import { Catalog, type PricingCatalog } from '@promptspend/core';
import { StrictMode, useLayoutEffect } from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';

import { loadMobileCatalog, readSavedCatalog, type MobileCatalogResult } from '@/data/catalog';
import { PRICES_OLD_AFTER_MS } from '@/lib/priceCheck';
import { OldPricesBar } from '@/components/OldPrices';
import { LaunchStateProvider, useLaunchState } from '@/state/useLaunchState';

jest.mock('@/data/catalog', () => ({
  ...jest.requireActual('@/data/catalog'),
  loadMobileCatalog: jest.fn(),
  readSavedCatalog: jest.fn(async () => null),
}));

jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

const NOW = new Date('2026-08-31T12:00:00.000Z');
const pricing: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: NOW.toISOString(),
  providers: [{ id: 'test', name: 'Test', country: 'US' }],
  models: [
    {
      id: 'claude-sonnet-5',
      providerId: 'test',
      displayName: 'Test Model',
      status: 'current',
      contextWindow: 128_000,
      pricing: { input: 1, output: 2 },
      tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
      capabilities: { reasoning: false, vision: false },
      provenance: { source: 'vendor', lastVerified: '2026-08-31' },
    },
  ],
};
const catalog = new Catalog(pricing);
const load = jest.mocked(loadMobileCatalog);
const readSaved = jest.mocked(readSavedCatalog);
let launch: ReturnType<typeof useLaunchState>;
const listeners = new Set<(state: AppStateStatus) => void>();

function result(refreshedAt = new Date(), warning: string | null = null): MobileCatalogResult {
  return { catalog, refreshedAt, warning, source: 'network' };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function Probe() {
  const value = useLaunchState();
  useLayoutEffect(() => {
    launch = value;
  }, [value]);
  return (
    <>
      <OldPricesBar />
      <Text>{value.catalogResult ? 'prices available' : 'no prices'}</Text>
    </>
  );
}

const OLD = 'Prices last checked Aug 31. Connect to update.';

async function mount() {
  const screen = await render(
    <LaunchStateProvider>
      <Probe />
    </LaunchStateProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  return screen;
}

describe('mounted catalog freshness and refresh ordering', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    await AsyncStorage.clear();
    load.mockReset();
    load.mockResolvedValue(result(NOW));
    listeners.clear();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.add(listener);
      return {
        remove: () => {
          listeners.delete(listener);
        },
      };
    });
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('prices that turn a day old stay, and the dated line appears by itself', async () => {
    load.mockResolvedValue(result(NOW));
    const screen = await mount();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(PRICES_OLD_AFTER_MS - 1_000);
    });
    expect(screen.queryByText(OLD)).toBeNull();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.getByText(OLD)).toBeTruthy();
    expect(screen.getByText('prices available')).toBeTruthy();
    expect(launch.catalogError).toBeNull();
    expect(() => launch.assertCurrentPricing()).not.toThrow();
    expect(load).toHaveBeenCalledTimes(1);
  });

  test('a slow download is not taken for one from the future', async () => {
    const slow = deferred<MobileCatalogResult>();
    load.mockImplementationOnce(() => slow.promise);
    const screen = await mount();
    jest.setSystemTime(new Date(NOW.getTime() + 9_000));
    await act(async () => {
      slow.resolve(result(new Date()));
      await slow.promise;
    });
    expect(screen.getByText('prices available')).toBeTruthy();
    expect(screen.queryByText(/Prices last checked/)).toBeNull();
  });

  test('a cold start offline a week later shows the saved prices and their date', async () => {
    jest.setSystemTime(new Date(NOW.getTime() + 7 * PRICES_OLD_AFTER_MS));
    readSaved.mockResolvedValueOnce({ ...result(NOW), source: 'cache' });
    load.mockRejectedValueOnce(new Error('offline'));
    const screen = await mount();
    expect(screen.getByText('prices available')).toBeTruthy();
    expect(screen.getByText(OLD)).toBeTruthy();
  });

  test('with no prices at all there is nothing to save or share', async () => {
    load.mockRejectedValueOnce(new Error('offline'));
    const screen = await mount();
    expect(screen.getByText('no prices')).toBeTruthy();
    expect(screen.queryByText(/Prices last checked/)).toBeNull();
    expect(() => launch.assertCurrentPricing()).toThrow(/no prices yet/i);
  });

  test('saved prices show at once while the download is still on its way', async () => {
    jest.setSystemTime(NOW);
    const saved: MobileCatalogResult = {
      ...result(new Date(NOW.getTime() - 3 * 60 * 60 * 1000)),
      source: 'cache',
    };
    const download = deferred<MobileCatalogResult>();
    readSaved.mockResolvedValueOnce(saved);
    load.mockImplementationOnce(() => download.promise);
    const screen = await mount();
    expect(screen.getByText('prices available')).toBeTruthy();
    expect(launch.catalogResult?.source).toBe('cache');
    expect(launch.refreshing).toBe(false);
    expect(launch.priceCheck).toMatch(/^Prices from .* · checking…$/);
    await act(async () => {
      download.resolve(result(NOW));
      await download.promise;
    });
    expect(launch.catalogResult?.source).toBe('network');
    expect(launch.priceCheck).toBe('Checked just now');
    // The same published file: nothing on screen has to be worked out again.
    expect(launch.catalogResult?.catalog).toBe(saved.catalog);
  });

  test('saved prices read late never replace a finished download', async () => {
    const slowDisk = deferred<MobileCatalogResult | null>();
    readSaved.mockImplementationOnce(() => slowDisk.promise);
    await mount();
    await act(async () => {
      slowDisk.resolve({ ...result(NOW), source: 'cache' });
      await slowDisk.promise;
    });
    expect(launch.catalogResult?.source).toBe('network');
  });

  test('a failed first download keeps the saved prices and says it could not check', async () => {
    readSaved.mockResolvedValueOnce({ ...result(NOW), source: 'cache' });
    load.mockRejectedValueOnce(new Error('offline'));
    const screen = await mount();
    expect(screen.getByText('prices available')).toBeTruthy();
    expect(launch.priceCheck).toContain('could not check for newer ones');
  });

  test.each([
    ['half an hour', 30, 1],
    ['two hours', 120, 2],
  ])('coming back after %s checks again only when it is worth it', async (_label, minutes, loads) => {
    const screen = await mount();
    await act(async () => {
      for (const listener of [...listeners]) listener('background');
    });
    jest.setSystemTime(new Date(NOW.getTime() + minutes * 60_000));
    await act(async () => {
      for (const listener of [...listeners]) listener('active');
    });
    expect(load).toHaveBeenCalledTimes(loads);
    expect(screen.getByText('prices available')).toBeTruthy();
    expect(launch.refreshing).toBe(false);
  });

  test('StrictMode replay does not leave hydration blocked or reject a duplicate load', async () => {
    await render(
      <StrictMode>
        <LaunchStateProvider>
          <Probe />
        </LaunchStateProvider>
      </StrictMode>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(launch.hydrated).toBe(true);
    expect(launch.persistenceBlocked).toBe(false);
    expect(launch.persistenceNotice).toBeNull();
    expect(launch.catalogResult).not.toBeNull();
  });

  test('UTC midnight updates pricingDay without discarding still-current catalog', async () => {
    const beforeMidnight = new Date('2026-08-31T23:59:59.000Z');
    jest.setSystemTime(beforeMidnight);
    load.mockResolvedValue(result(beforeMidnight));
    await mount();
    expect(launch.pricingDay).toBe('2026-08-31');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(launch.pricingDay).toBe('2026-09-01');
    expect(launch.catalogResult).not.toBeNull();
    expect(() => launch.assertCurrentPricing()).not.toThrow();
  });

  test("action-time date guard requests rerender before sharing yesterday's promotion", async () => {
    const beforeMidnight = new Date('2026-08-31T23:59:59.000Z');
    jest.setSystemTime(beforeMidnight);
    load.mockResolvedValue(result(beforeMidnight));
    await mount();
    jest.setSystemTime(new Date('2026-09-01T00:00:00.000Z'));
    await act(async () => {
      expect(() => launch.assertCurrentPricing()).toThrow(/pricing date has changed/i);
    });
    expect(launch.pricingDay).toBe('2026-09-01');
    expect(() => launch.assertCurrentPricing()).not.toThrow();
  });

  test('coming back days later keeps the prices, dated, until the new ones arrive', async () => {
    const screen = await mount();
    await act(async () => {
      for (const listener of [...listeners]) listener('background');
    });
    jest.setSystemTime(new Date(NOW.getTime() + 3 * PRICES_OLD_AFTER_MS));
    const pending = deferred<MobileCatalogResult>();
    load.mockImplementationOnce(() => pending.promise);
    await act(async () => {
      for (const listener of [...listeners]) listener('active');
    });
    expect(screen.getByText('prices available')).toBeTruthy();
    expect(screen.getByText(OLD)).toBeTruthy();
    const refreshed = result(new Date());
    await act(async () => {
      pending.resolve(refreshed);
      await pending.promise;
    });
    expect(launch.catalogResult?.refreshedAt).toEqual(refreshed.refreshedAt);
    expect(screen.queryByText(OLD)).toBeNull();
  });

  test('late older failure cannot replace the newer successful refresh', async () => {
    await mount();
    const older = deferred<MobileCatalogResult>();
    const newer = deferred<MobileCatalogResult>();
    load.mockImplementationOnce(() => older.promise).mockImplementationOnce(() => newer.promise);
    let first!: Promise<void>;
    let second!: Promise<void>;
    await act(async () => {
      first = launch.refreshCatalog();
      second = launch.refreshCatalog();
    });
    const newest = result(NOW, 'newer result');
    await act(async () => {
      newer.resolve(newest);
      await second;
    });
    await act(async () => {
      older.reject(new Error('older request failed'));
      await first;
    });
    expect(launch.catalogResult).toEqual(newest);
    expect(launch.catalogError).toBeNull();
    expect(launch.refreshing).toBe(false);
  });

  test('late older success cannot replace the latest accepted refresh', async () => {
    await mount();
    const older = deferred<MobileCatalogResult>();
    const newer = deferred<MobileCatalogResult>();
    load.mockImplementationOnce(() => older.promise).mockImplementationOnce(() => newer.promise);
    let first!: Promise<void>;
    let second!: Promise<void>;
    await act(async () => {
      first = launch.refreshCatalog();
      second = launch.refreshCatalog();
    });
    const newest = result(NOW, 'newer result');
    await act(async () => {
      newer.resolve(newest);
      await second;
    });
    await act(async () => {
      older.resolve(result(NOW, 'older result'));
      await first;
    });
    expect(launch.catalogResult).toEqual(newest);
  });
});
