jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// @expo/vector-icons loads its glyph font through expo-font when an icon
// mounts. Under jest-expo 58 the asset registry that expo-asset consults has no
// entry for the font module, so the load rejects ("Module is missing from the
// asset registry") and fails whichever test rendered an icon. No test depends
// on a real font, so treat every font as already loaded.
jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  isLoaded: jest.fn(() => true),
  loadAsync: jest.fn(() => Promise.resolve()),
}));

// Firebase Analytics is a native module that does not exist under jest. Every
// call resolves and is recorded, so tests can check exactly what would be sent.
jest.mock('@react-native-firebase/analytics', () => ({
  getAnalytics: jest.fn(() => ({})),
  logEvent: jest.fn(() => Promise.resolve()),
  logScreenView: jest.fn(() => Promise.resolve()),
  resetAnalyticsData: jest.fn(() => Promise.resolve()),
  setAnalyticsCollectionEnabled: jest.fn(() => Promise.resolve()),
  setConsent: jest.fn(() => Promise.resolve()),
}));

// The Facebook SDK is a native module too; every call is recorded so tests can
// check when ad events start and stop.
jest.mock('react-native-fbsdk-next', () => ({
  Settings: {
    initializeSDK: jest.fn(),
    setAdvertiserTrackingEnabled: jest.fn(() => Promise.resolve(true)),
    setAdvertiserIDCollectionEnabled: jest.fn(),
    setAutoLogAppEventsEnabled: jest.fn(),
  },
  AppEventsLogger: {
    AppEvents: { CompletedRegistration: 'fb_mobile_complete_registration' },
    logEvent: jest.fn(),
  },
}));

// Apple's App Tracking Transparency prompt. Unanswered by default; a test sets
// the answer it needs with mockResolvedValue.
jest.mock('expo-tracking-transparency', () => {
  const unanswered = { status: 'undetermined', granted: false, canAskAgain: true, expires: 'never' };
  return {
    getTrackingPermissionsAsync: jest.fn(() => Promise.resolve(unanswered)),
    requestTrackingPermissionsAsync: jest.fn(() =>
      Promise.resolve({ ...unanswered, status: 'granted', granted: true, canAskAgain: false }),
    ),
  };
});

// The phone's safe areas come from a native module. Zero everywhere, unless a
// test wraps its component in a SafeAreaInsetsContext.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

// The tests run in Node, which has more JavaScript than a phone does. Whatever a
// phone lacks is removed here, so code that needs it fails in a test instead of
// on someone's phone. Read from both phones' engines on 2026-12-30 (React Native
// 0.88.2); read it again when React Native is upgraded. The iPhone alone lacks
// Intl.NumberFormat.formatToParts (github.com/facebook/hermes/issues/1188);
// Android lacks all the others too. Two are left in because Jest's fake clock
// needs them: Intl.DateTimeFormat's formatRange and formatRangeToParts.
const typedArray = Object.getPrototypeOf(Uint8Array.prototype) as object;
const NOT_ON_PHONES: [object, string[]][] = [
  [globalThis, ['Atomics', 'Float16Array', 'SharedArrayBuffer']],
  [Array, ['fromAsync']],
  [Array.prototype, ['toSorted']],
  [ArrayBuffer.prototype, ['maxByteLength', 'resizable', 'resize', 'transfer', 'transferToFixedLength']],
  [DataView.prototype, ['getFloat16', 'setFloat16']],
  [
    Intl,
    [
      'DisplayNames',
      'DurationFormat',
      'ListFormat',
      'Locale',
      'PluralRules',
      'RelativeTimeFormat',
      'Segmenter',
      'supportedValuesOf',
    ],
  ],
  [Intl.NumberFormat.prototype, ['formatRange', 'formatRangeToParts', 'formatToParts']],
  [JSON, ['isRawJSON', 'rawJSON']],
  [Math, ['f16round']],
  [RegExp, ['escape']],
  [RegExp.prototype, ['unicodeSets']],
  [typedArray, ['toReversed', 'toSorted', 'with']],
];
for (const [owner, names] of NOT_ON_PHONES) for (const name of names) Reflect.deleteProperty(owner, name);
