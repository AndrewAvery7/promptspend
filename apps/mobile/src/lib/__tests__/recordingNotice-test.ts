import AsyncStorage from '@react-native-async-storage/async-storage';
import * as clarityModule from '@microsoft/react-native-clarity';
import { Alert, type AlertButton } from 'react-native';

import { showRecordingNoticeOnce, RECORDING_NOTICE_MESSAGE } from '../recordingNotice';
import {
  getUsageStatsEnabled,
  RECORDING_NOTICE_STORAGE_KEY,
  resetUsageStatsForTests,
  USAGE_STATS_STORAGE_KEY,
} from '../usageStats';

const clarity = clarityModule as jest.Mocked<typeof clarityModule>;
const alertSpy = jest.spyOn(Alert, 'alert');

/** Presses the named button on the alert the notice just showed. */
function press(label: string) {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[];
  buttons.find((b) => b.text === label)?.onPress?.();
}

beforeEach(async () => {
  resetUsageStatsForTests();
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => undefined);
  await AsyncStorage.clear();
});

it('shows once, names Clarity and the way to turn it off, and OK starts recording', async () => {
  const shown = showRecordingNoticeOnce();
  await new Promise((r) => setTimeout(r, 0));
  expect(alertSpy).toHaveBeenCalledTimes(1);
  expect(RECORDING_NOTICE_MESSAGE).toMatch(/Microsoft Clarity/);
  expect(RECORDING_NOTICE_MESSAGE).toMatch(/Data & Alerts/);
  expect(clarity.initialize).not.toHaveBeenCalled();
  press('OK');
  await shown;
  expect(clarity.initialize).toHaveBeenCalledTimes(1);
  await showRecordingNoticeOnce();
  expect(alertSpy).toHaveBeenCalledTimes(1);
});

it('Turn off switches usage statistics off and never records', async () => {
  const shown = showRecordingNoticeOnce();
  await new Promise((r) => setTimeout(r, 0));
  press('Turn off');
  await shown;
  expect(await getUsageStatsEnabled()).toBe(false);
  expect(await AsyncStorage.getItem(USAGE_STATS_STORAGE_KEY)).toBe('off');
  expect(await AsyncStorage.getItem(RECORDING_NOTICE_STORAGE_KEY)).toBe('seen');
  expect(clarity.initialize).not.toHaveBeenCalled();
});

it('is not shown while usage statistics are off', async () => {
  await AsyncStorage.setItem(USAGE_STATS_STORAGE_KEY, 'off');
  await showRecordingNoticeOnce();
  expect(alertSpy).not.toHaveBeenCalled();
});
