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

// Microsoft Clarity and the Facebook SDK are native modules too; every call is
// recorded so tests can check when recording and ad events start and stop.
jest.mock('@microsoft/react-native-clarity', () => ({
  initialize: jest.fn(),
  pause: jest.fn(() => Promise.resolve(true)),
  resume: jest.fn(() => Promise.resolve(true)),
}));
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
