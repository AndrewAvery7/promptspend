import AsyncStorage from '@react-native-async-storage/async-storage';
import * as firebase from '@react-native-firebase/analytics';
import * as att from 'expo-tracking-transparency';
import { Platform } from 'react-native';

import {
  adSignalsAllowed,
  askToTrack,
  eventPayload,
  refreshAdConsent,
  getUsageStatsEnabled,
  initUsageStats,
  resetUsageStatsForTests,
  screenForPath,
  setUsageStatsEnabled,
  trackEvent,
  trackOnce,
  trackScreen,
  USAGE_STATS_STORAGE_KEY,
  type UsageEvent,
} from '../usageStats';

const mocked = firebase as jest.Mocked<typeof firebase>;
const tracking = att as jest.Mocked<typeof att>;
const answer = (status: 'granted' | 'denied' | 'undetermined') =>
  ({
    status,
    granted: status === 'granted',
    canAskAgain: status === 'undetermined',
    expires: 'never',
  }) as Awaited<ReturnType<typeof att.getTrackingPermissionsAsync>>;
const setOS = (os: 'ios' | 'android') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const originalOS = Platform.OS;

beforeEach(async () => {
  resetUsageStatsForTests();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  setOS(originalOS as 'ios' | 'android');
  tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('undetermined'));
});

// Owner decision 2026-11-29: the advertising ID and Google's ad signals are on,
// on iPhone only after Allow on Apple's prompt.
describe('advertising consent', () => {
  it('grants ad signals on Android without asking', async () => {
    setOS('android');
    expect(await adSignalsAllowed()).toBe(true);
    await initUsageStats();
    expect(mocked.setConsent).toHaveBeenCalledWith(expect.anything(), {
      analytics_storage: true,
      ad_storage: true,
      ad_user_data: true,
      ad_personalization: true,
    });
    expect(tracking.requestTrackingPermissionsAsync).not.toHaveBeenCalled();
  });

  it('denies ad signals on iPhone until the person taps Allow, before collection starts', async () => {
    setOS('ios');
    await initUsageStats();
    expect(mocked.setConsent).toHaveBeenCalledWith(expect.anything(), {
      analytics_storage: true,
      ad_storage: false,
      ad_user_data: false,
      ad_personalization: false,
    });
    expect(mocked.setConsent.mock.invocationCallOrder[0]).toBeLessThan(
      mocked.setAnalyticsCollectionEnabled.mock.invocationCallOrder[0]!,
    );
  });

  it('asks once on iPhone and grants ad signals after Allow', async () => {
    setOS('ios');
    tracking.getTrackingPermissionsAsync
      .mockResolvedValueOnce(answer('undetermined'))
      .mockResolvedValueOnce(answer('undetermined'))
      .mockResolvedValue(answer('granted'));
    await askToTrack();
    expect(tracking.requestTrackingPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mocked.setConsent).toHaveBeenLastCalledWith(expect.anything(), {
      analytics_storage: true,
      ad_storage: true,
      ad_user_data: true,
      ad_personalization: true,
    });
  });

  it('keeps ad signals off on iPhone after Ask App Not to Track, and never asks again', async () => {
    setOS('ios');
    tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('denied'));
    await askToTrack();
    expect(tracking.requestTrackingPermissionsAsync).not.toHaveBeenCalled();
    expect(mocked.setConsent).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ ad_storage: false, ad_user_data: false, ad_personalization: false }),
    );
  });

  it('withdraws ad signals when tracking is turned off later in Settings', async () => {
    setOS('ios');
    tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('granted'));
    await initUsageStats();
    expect(mocked.setConsent).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ ad_personalization: true }),
    );
    tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('denied'));
    await refreshAdConsent();
    expect(mocked.setConsent).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ ad_storage: false, ad_user_data: false, ad_personalization: false }),
    );
  });

  it('does not ask while usage statistics are switched off', async () => {
    setOS('ios');
    await AsyncStorage.setItem(USAGE_STATS_STORAGE_KEY, 'off');
    await askToTrack();
    expect(tracking.requestTrackingPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('screen names', () => {
  it('maps the app routes to fixed names', () => {
    expect(screenForPath('/')).toBe('home');
    expect(screenForPath('/estimate')).toBe('estimate');
    expect(screenForPath('/compare')).toBe('compare');
    expect(screenForPath('/data')).toBe('data');
    expect(screenForPath('/learn')).toBe('learn');
    expect(screenForPath('/receipt')).toBe('receipt');
  });

  it('never passes on a query, a hash, or an unknown path', () => {
    expect(screenForPath('/estimate?in=1200&model=gpt')).toBe('estimate');
    expect(screenForPath('/estimate#prompt')).toBe('estimate');
    expect(screenForPath('/my pasted prompt')).toBeNull();
    expect(screenForPath('/index')).toBeNull();
  });
});

describe('event payloads', () => {
  it('sends only fixed names and fixed values', () => {
    expect(eventPayload({ name: 'share', content: 'estimate', method: 'text' })).toEqual({
      name: 'share',
      params: { content_type: 'estimate', method: 'text' },
    });
    expect(eventPayload({ name: 'link_open', link: 'privacy' })).toEqual({
      name: 'link_open',
      params: { link: 'privacy' },
    });
    expect(eventPayload({ name: 'tutorial_complete' })).toEqual({ name: 'tutorial_complete', params: {} });
  });

  it('drops any value that is not on the lists', () => {
    const typed = {
      name: 'share',
      content: 'Summarize my contract',
      method: 'text',
    } as unknown as UsageEvent;
    const link = { name: 'link_open', link: 'https://example.com/?q=secret' } as unknown as UsageEvent;
    const unknown = { name: 'prompt_text', text: 'hello' } as unknown as UsageEvent;
    expect(eventPayload(typed)).toBeNull();
    expect(eventPayload(link)).toBeNull();
    expect(eventPayload(unknown)).toBeNull();
  });
});

describe('collection', () => {
  it('starts collection by default and sends screens and events', async () => {
    trackScreen('/compare');
    trackEvent({ name: 'alert_signup_sent' });
    await settle();
    expect(mocked.setAnalyticsCollectionEnabled).toHaveBeenCalledWith(expect.anything(), true);
    expect(mocked.logScreenView).toHaveBeenCalledWith(expect.anything(), {
      screen_class: 'compare',
      screen_name: 'compare',
    });
    expect(mocked.logEvent).toHaveBeenCalledWith(expect.anything(), 'alert_signup_sent', {});
  });

  it('sends nothing at all once switched off, and clears data on the device', async () => {
    await setUsageStatsEnabled(false);
    expect(await AsyncStorage.getItem(USAGE_STATS_STORAGE_KEY)).toBe('off');
    expect(mocked.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(expect.anything(), false);
    expect(mocked.resetAnalyticsData).toHaveBeenCalled();
    trackScreen('/estimate');
    trackEvent({ name: 'tutorial_complete' });
    await settle();
    expect(mocked.logScreenView).not.toHaveBeenCalled();
    expect(mocked.logEvent).not.toHaveBeenCalled();
  });

  it('remembers the off choice on the next launch before anything is sent', async () => {
    await AsyncStorage.setItem(USAGE_STATS_STORAGE_KEY, 'off');
    trackScreen('/');
    await settle();
    expect(await getUsageStatsEnabled()).toBe(false);
    expect(mocked.setAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(expect.anything(), true);
    expect(mocked.logScreenView).not.toHaveBeenCalled();
  });

  it('can be switched back on', async () => {
    await setUsageStatsEnabled(false);
    await setUsageStatsEnabled(true);
    expect(await getUsageStatsEnabled()).toBe(true);
    expect(await AsyncStorage.getItem(USAGE_STATS_STORAGE_KEY)).toBe('on');
  });

  it('does nothing outside iOS and Android', async () => {
    let isolated: jest.Mocked<typeof firebase> | undefined;
    /* eslint-disable @typescript-eslint/no-require-imports -- a fresh module registry needs require() */
    jest.isolateModules(() => {
      const { Platform: isolatedPlatform } = require('react-native') as { Platform: typeof Platform };
      Object.defineProperty(isolatedPlatform, 'OS', { configurable: true, value: 'web' });
      isolated = require('@react-native-firebase/analytics') as jest.Mocked<typeof firebase>;
      const web = require('../usageStats') as typeof import('../usageStats');
      web.trackScreen('/estimate');
      web.trackEvent({ name: 'tutorial_complete' });
    });
    /* eslint-enable @typescript-eslint/no-require-imports */
    await settle();
    expect(isolated?.getAnalytics).not.toHaveBeenCalled();
    expect(isolated?.logScreenView).not.toHaveBeenCalled();
    expect(isolated?.logEvent).not.toHaveBeenCalled();
  });

  it('is safe to start more than once', async () => {
    await Promise.all([initUsageStats(), initUsageStats()]);
    expect(mocked.setAnalyticsCollectionEnabled).toHaveBeenCalledTimes(1);
  });
});

test('counts a changed estimate once each time the app opens, however much is typed', async () => {
  await initUsageStats();
  jest.clearAllMocks();
  for (let index = 0; index < 5; index += 1) trackOnce({ name: 'estimate_changed' });
  await settle();
  expect(mocked.logEvent).toHaveBeenCalledTimes(1);
});

test('refuses an input mode or savings idea that is not on the list', () => {
  expect(eventPayload({ name: 'input_mode', mode: 'text' })).toEqual({
    name: 'input_mode',
    params: { mode: 'text' },
  });
  expect(eventPayload({ name: 'input_mode', mode: 'my private prompt' } as unknown as UsageEvent)).toBeNull();
  expect(eventPayload({ name: 'savings_applied', idea: 'gpt-5' } as unknown as UsageEvent)).toBeNull();
});
