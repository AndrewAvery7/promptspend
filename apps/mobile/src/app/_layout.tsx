import Ionicons, { type IconName } from '@/components/Icon';
import { Tabs, useGlobalSearchParams, usePathname } from 'expo-router';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, type ColorValue } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LaunchStateProvider, useLaunchState } from '@/state/useLaunchState';
import { LateErrors } from '@/components/ErrorScreen';
import { GuidedTourProvider } from '@/components/GuidedTour';
import { HomeWidgetUpdater } from '@/components/HomeWidgetUpdater';
import { SharedText } from '@/components/SharedText';
import { TabName } from '@/components/TabName';
import { UpdateReadyBar } from '@/components/UpdateReadyBar';
import { noteScreen, reportCrashes } from '@/lib/errorReports';
import { getTabBarNavigatorStyle, tabFor, TABS } from '@/lib/tabBarLayout';
import { MobileThemeProvider, useMobileTheme } from '@/theme/useMobileTheme';
import { askToTrack, initUsageStats, refreshAdConsent, trackEvent, trackScreen } from '@/lib/usageStats';

export { AppErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

reportCrashes();

// Expo Router reads this before the tab navigator mounts. Keeping Home as the
// anchor puts it beneath any deep-linked tab, so back navigation lands there.
// The launch URL still decides the first screen; index redirects `/` to Home.
export const unstable_settings = { anchor: 'home' };

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LateErrors />
      <MobileThemeProvider>
        <LaunchStateProvider>
          <GuidedTourProvider>
            <UsageStatsTracker />
            <ThemedTabs />
            <UpdateReadyBar />
            <HomeWidgetUpdater />
            <SharedText />
          </GuidedTourProvider>
        </LaunchStateProvider>
      </MobileThemeProvider>
    </SafeAreaProvider>
  );
}

// Reports which screen is open (a fixed list of names, never the address's
// query or anything typed) and whether the app was opened from a link.
function UsageStatsTracker() {
  const pathname = usePathname();
  const { hydrated, onboardingComplete } = useLaunchState();
  // Apple's "Allow tracking?"
  // prompt (iPhone only, once): never during onboarding
  // (docs/MOBILE_LAUNCH_RELEASE.md), a few seconds after it is done or on a
  // later launch, and only while the app is in front, since iOS drops a request
  // made while the app is still becoming active.
  useEffect(() => {
    if (!hydrated || !onboardingComplete) return;
    const ask = setTimeout(() => {
      if (AppState.currentState !== 'active') return;
      void askToTrack();
    }, 3000);
    return () => clearTimeout(ask);
  }, [hydrated, onboardingComplete]);
  // The tracking answer can change in Settings while the app is in the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshAdConsent();
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    void Linking.getInitialURL()
      .then((url) => {
        void initUsageStats();
        if (url?.startsWith('https://promptspend.com/')) trackEvent({ name: 'opened_from_link' });
      })
      .catch(() => void initUsageStats());
  }, []);
  useEffect(() => {
    noteScreen(pathname);
    trackScreen(pathname);
  }, [pathname]);
  return null;
}

function ThemedTabs() {
  const { isDark, theme } = useMobileTheme();
  const params = useGlobalSearchParams<{ from?: string; view?: string }>();
  const current = tabFor(usePathname(), params);
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tabs
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: theme.background },
          tabBarHideOnKeyboard: true,
          tabBarItemStyle: { minHeight: 58, paddingHorizontal: 0, paddingVertical: 4 },
          tabBarStyle: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            ...getTabBarNavigatorStyle(),
          },
        }}
      >
        <Tabs.Screen name="index" options={{ href: null }} />
        <Tabs.Screen name="receipt" options={{ href: null, title: 'PromptSpend It' }} />
        <Tabs.Screen name="images" options={{ href: null, title: 'Image prices' }} />
        <Tabs.Screen name="video" options={{ href: null, title: 'Video prices' }} />
        {TABS.map(({ icon, label, name, spoken }) => {
          const lit = name === current;
          const color: ColorValue = lit ? theme.accent : theme.mutedText;
          const glyph: IconName = lit ? icon : `${icon}-outline`;
          return (
            <Tabs.Screen
              key={name}
              // Settings shares the Prices screen, so its tab leads back to the prices.
              listeners={({ navigation }) => ({
                tabPress: () => {
                  if (name === 'data') navigation.setParams({ view: undefined });
                },
              })}
              name={name}
              options={{
                tabBarAccessibilityLabel: spoken,
                tabBarIcon: ({ size }) => <Ionicons color={color} name={glyph} size={size} />,
                tabBarLabel: () => <TabName color={color}>{label}</TabName>,
                title: label,
              }}
            />
          );
        })}
      </Tabs>
    </>
  );
}
