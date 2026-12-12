import AsyncStorage from '@react-native-async-storage/async-storage';
import * as clarityModule from '@microsoft/react-native-clarity';
import * as att from 'expo-tracking-transparency';
import * as fbsdk from 'react-native-fbsdk-next';
import { Platform } from 'react-native';

import { CLARITY_PROJECT_ID, pauseRecordingWhileOpen, skipRecordingThisLaunch } from '../adTools';
import {
  initUsageStats,
  markRecordingNoticeSeen,
  RECORDING_NOTICE_STORAGE_KEY,
  recordingNoticeDue,
  refreshAdConsent,
  resetUsageStatsForTests,
  setUsageStatsEnabled,
  trackEvent,
  USAGE_STATS_STORAGE_KEY,
} from '../usageStats';

const clarity = clarityModule as jest.Mocked<typeof clarityModule>;
const fb = fbsdk as unknown as {
  Settings: Record<string, jest.Mock>;
  AppEventsLogger: { logEvent: jest.Mock; AppEvents: Record<string, string> };
};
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
const settle = () => new Promise((r) => setTimeout(r, 0));
const originalOS = Platform.OS;

beforeEach(async () => {
  resetUsageStatsForTests();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  // Most tests start after the one-time recording notice was answered; the
  // notice's own tests clear this.
  await AsyncStorage.setItem(RECORDING_NOTICE_STORAGE_KEY, 'seen');
  setOS(originalOS as 'ios' | 'android');
  tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('undetermined'));
});

describe('Microsoft Clarity', () => {
  it('starts with the app project once statistics are on', async () => {
    await initUsageStats();
    expect(clarity.initialize).toHaveBeenCalledTimes(1);
    expect(clarity.initialize).toHaveBeenCalledWith(CLARITY_PROJECT_ID);
  });

  it('never starts while statistics are off, and pauses when they are turned off', async () => {
    await AsyncStorage.setItem(USAGE_STATS_STORAGE_KEY, 'off');
    await initUsageStats();
    expect(clarity.initialize).not.toHaveBeenCalled();
    await setUsageStatsEnabled(true);
    expect(clarity.initialize).toHaveBeenCalledTimes(1);
    await setUsageStatsEnabled(false);
    expect(clarity.pause).toHaveBeenCalled();
  });

  it('never starts in a launch that came from a price-alert link', async () => {
    skipRecordingThisLaunch();
    await initUsageStats();
    await refreshAdConsent();
    expect(clarity.initialize).not.toHaveBeenCalled();
  });

  it('pauses while price-alert management is open, and resumes after', async () => {
    await initUsageStats();
    const end = pauseRecordingWhileOpen();
    await settle();
    expect(clarity.pause).toHaveBeenCalledTimes(1);
    end();
    end();
    await settle();
    expect(clarity.resume).toHaveBeenCalledTimes(1);
  });
});

describe('screen-recording notice', () => {
  beforeEach(async () => {
    await AsyncStorage.removeItem(RECORDING_NOTICE_STORAGE_KEY);
  });

  it('keeps Clarity from starting until the notice is answered', async () => {
    await initUsageStats();
    expect(clarity.initialize).not.toHaveBeenCalled();
    expect(await recordingNoticeDue()).toBe(true);
    await markRecordingNoticeSeen();
    expect(clarity.initialize).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(RECORDING_NOTICE_STORAGE_KEY)).toBe('seen');
    expect(await recordingNoticeDue()).toBe(false);
  });

  it('is not due while statistics are off, and answering it then starts nothing', async () => {
    await AsyncStorage.setItem(USAGE_STATS_STORAGE_KEY, 'off');
    expect(await recordingNoticeDue()).toBe(false);
    await markRecordingNoticeSeen();
    expect(clarity.initialize).not.toHaveBeenCalled();
  });

  it('remembers the answer on the next launch', async () => {
    await markRecordingNoticeSeen();
    resetUsageStatsForTests();
    jest.clearAllMocks();
    await initUsageStats();
    expect(clarity.initialize).toHaveBeenCalledTimes(1);
  });
});

describe('Facebook SDK', () => {
  it('starts with app events on Android, with the advertising ID', async () => {
    setOS('android');
    await initUsageStats();
    expect(fb.Settings.initializeSDK).toHaveBeenCalledTimes(1);
    expect(fb.Settings.setAutoLogAppEventsEnabled).toHaveBeenLastCalledWith(true);
    expect(fb.Settings.setAdvertiserIDCollectionEnabled).toHaveBeenLastCalledWith(true);
    expect(fb.Settings.setAdvertiserTrackingEnabled).not.toHaveBeenCalled();
  });

  it('on iPhone, sends Meta nothing at all until Allow', async () => {
    setOS('ios');
    await initUsageStats();
    trackEvent({ name: 'alert_signup_sent' });
    await settle();
    expect(fb.Settings.initializeSDK).not.toHaveBeenCalled();
    expect(fb.Settings.setAutoLogAppEventsEnabled).not.toHaveBeenCalledWith(true);
    expect(fb.AppEventsLogger.logEvent).not.toHaveBeenCalled();
    tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('granted'));
    await refreshAdConsent();
    expect(fb.Settings.initializeSDK).toHaveBeenCalledTimes(1);
    expect(fb.Settings.setAdvertiserTrackingEnabled).toHaveBeenLastCalledWith(true);
    expect(fb.Settings.setAdvertiserIDCollectionEnabled).toHaveBeenLastCalledWith(true);
    expect(fb.Settings.setAutoLogAppEventsEnabled).toHaveBeenLastCalledWith(true);
  });

  it('on iPhone, stops again if Allow is withdrawn in Settings', async () => {
    setOS('ios');
    tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('granted'));
    await initUsageStats();
    tracking.getTrackingPermissionsAsync.mockResolvedValue(answer('denied'));
    await refreshAdConsent();
    expect(fb.Settings.setAutoLogAppEventsEnabled).toHaveBeenLastCalledWith(false);
    expect(fb.Settings.setAdvertiserTrackingEnabled).toHaveBeenLastCalledWith(false);
    trackEvent({ name: 'alert_signup_sent' });
    await settle();
    expect(fb.AppEventsLogger.logEvent).not.toHaveBeenCalled();
  });

  it('stops app events and the advertising ID when statistics are turned off', async () => {
    setOS('android');
    await initUsageStats();
    await setUsageStatsEnabled(false);
    expect(fb.Settings.setAutoLogAppEventsEnabled).toHaveBeenLastCalledWith(false);
    expect(fb.Settings.setAdvertiserIDCollectionEnabled).toHaveBeenLastCalledWith(false);
  });

  it('sends a price-alert sign-up as "complete registration", with no details', async () => {
    setOS('android');
    await initUsageStats();
    trackEvent({ name: 'alert_signup_sent' });
    await settle();
    expect(fb.AppEventsLogger.logEvent).toHaveBeenCalledTimes(1);
    expect(fb.AppEventsLogger.logEvent).toHaveBeenCalledWith('fb_mobile_complete_registration');
  });

  it('sends no other event of ours, and nothing while statistics are off', async () => {
    setOS('android');
    await initUsageStats();
    trackEvent({ name: 'tutorial_complete' });
    trackEvent({ name: 'share', content: 'estimate', method: 'text' });
    await settle();
    expect(fb.AppEventsLogger.logEvent).not.toHaveBeenCalled();
    await setUsageStatsEnabled(false);
    trackEvent({ name: 'alert_signup_sent' });
    await settle();
    expect(fb.AppEventsLogger.logEvent).not.toHaveBeenCalled();
  });
});
