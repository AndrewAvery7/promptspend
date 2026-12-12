import { Alert } from 'react-native';

import { markRecordingNoticeSeen, recordingNoticeDue, setUsageStatsEnabled } from './usageStats';

/**
 * The one-time screen-recording notice (owner decision 2026-12-12: keep
 * Microsoft Clarity and the Facebook SDK, and tell people plainly about the
 * recordings). App Review Guideline 2.5.14 asks for a clear indication before
 * user activity is recorded, so Clarity does not start until this has been
 * answered (`adTools.ts`).
 *
 * Shown once, after onboarding and before Apple's tracking prompt, only while
 * usage statistics are on. "Turn off" switches all usage statistics off, the
 * same as the Data & Alerts switch; "OK" lets recording start. Either answer
 * is saved, so the notice never comes back.
 */

export const RECORDING_NOTICE_TITLE = 'PromptSpend records how its screens are used';
export const RECORDING_NOTICE_MESSAGE =
  'To see where people get stuck, the app records taps and screen changes with Microsoft Clarity. ' +
  'Every word, number and image is hidden on your phone before anything is sent, so a recording never ' +
  'shows what you type or paste. You can turn this and the other usage statistics off at any time in ' +
  'Data & Alerts, under Privacy & support.';

/** Shows the notice if it is due, and resolves once it has been answered (or at once if not due). */
export async function showRecordingNoticeOnce(): Promise<void> {
  if (!(await recordingNoticeDue())) return;
  await new Promise<void>((resolve) => {
    Alert.alert(
      RECORDING_NOTICE_TITLE,
      RECORDING_NOTICE_MESSAGE,
      [
        {
          text: 'Turn off',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await setUsageStatsEnabled(false);
              await markRecordingNoticeSeen();
              resolve();
            })();
          },
        },
        {
          text: 'OK',
          style: 'default',
          isPreferred: true,
          onPress: () => {
            void markRecordingNoticeSeen().then(resolve);
          },
        },
      ],
      { cancelable: false },
    );
  });
}
