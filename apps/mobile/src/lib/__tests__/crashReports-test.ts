import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, TurboModuleRegistry } from 'react-native';

import { syncCrashReports } from '../crashReports';
import {
  initUsageStats,
  resetUsageStatsForTests,
  setUsageStatsEnabled,
  USAGE_STATS_STORAGE_KEY,
} from '../usageStats';

const reporter = {
  setCrashlyticsCollectionEnabled: jest.fn(() => Promise.resolve(null)),
  deleteUnsentReports: jest.fn(() => Promise.resolve(null)),
};
const get = jest.spyOn(TurboModuleRegistry, 'get');
const originalOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

beforeEach(async () => {
  resetUsageStatsForTests();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  get.mockReturnValue(reporter as never);
});
afterAll(() => {
  setOS(originalOS);
  get.mockRestore();
});

describe.each(['ios', 'android'])('crash reports on %s', (os) => {
  beforeEach(() => setOS(os));

  it('start with the saved choice, which is on unless switched off', async () => {
    await initUsageStats();
    expect(get).toHaveBeenCalledWith('NativeRNFBTurboCrashlytics');
    expect(reporter.setCrashlyticsCollectionEnabled.mock.calls).toEqual([[true]]);
    expect(reporter.deleteUnsentReports).not.toHaveBeenCalled();
  });

  it('stay off, and delete what is on the phone, while the switch is off', async () => {
    await AsyncStorage.setItem(USAGE_STATS_STORAGE_KEY, 'off');
    await initUsageStats();
    expect(reporter.setCrashlyticsCollectionEnabled.mock.calls).toEqual([[false]]);
    expect(reporter.deleteUnsentReports).toHaveBeenCalledTimes(1);
  });

  it('follow the switch in Settings', async () => {
    await setUsageStatsEnabled(false);
    await setUsageStatsEnabled(true);
    expect(reporter.setCrashlyticsCollectionEnabled.mock.calls).toEqual([[true], [false], [true]]);
  });
});

it('do nothing on the web, in a build without them, or when the phone refuses', async () => {
  setOS('web');
  await syncCrashReports(true);
  expect(get).not.toHaveBeenCalled();
  setOS('android');
  get.mockReturnValue(null);
  await expect(syncCrashReports(true)).resolves.toBeUndefined();
  get.mockReturnValue(reporter as never);
  reporter.setCrashlyticsCollectionEnabled.mockRejectedValueOnce(new Error('no'));
  await expect(syncCrashReports(false)).resolves.toBeUndefined();
});
