import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs, usePathname } from 'expo-router';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, type ColorValue } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LaunchStateProvider, useLaunchState } from '@/state/useLaunchState';
import { GuidedTourProvider } from '@/components/GuidedTour';
import { AppText, FONT_FAMILIES } from '@/components/AppText';
import { getTabBarNavigatorStyle } from '@/lib/tabBarLayout';
import { MobileThemeProvider, useMobileTheme } from '@/theme/useMobileTheme';
import { askToTrack, initUsageStats, refreshAdConsent, trackEvent, trackScreen } from '@/lib/usageStats';
import { skipRecordingThisLaunch } from '@/lib/adTools';
import { showRecordingNoticeOnce } from '@/lib/recordingNotice';

// Expo Router reads this before the tab navigator mounts. Keeping Home as the
// anchor puts it beneath any deep-linked tab, so back navigation lands there.
// The launch URL still decides the first screen; index redirects `/` to Home.
export const unstable_settings = { anchor: 'home' };

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <MobileThemeProvider>
        <LaunchStateProvider>
          <GuidedTourProvider>
            <UsageStatsTracker />
            <ThemedTabs />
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
  // The one-time screen-recording notice, then Apple's "Allow tracking?"
  // prompt (iPhone only, once): never during onboarding
  // (docs/MOBILE_LAUNCH_RELEASE.md), a few seconds after it is done or on a
  // later launch, and only while the app is in front, since iOS drops a request
  // made while the app is still becoming active. The notice is answered first,
  // so the two never stack.
  useEffect(() => {
    if (!hydrated || !onboardingComplete) return;
    const ask = setTimeout(() => {
      if (AppState.currentState !== 'active') return;
      void showRecordingNoticeOnce()
        .catch(() => undefined)
        .then(() => askToTrack());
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
    // A launch from a price-alert link (its address carries the private key)
    // is never recorded by Clarity, decided before recording can start.
    void Linking.getInitialURL()
      .then((url) => {
        if (url && /[?&]alerts=/.test(url)) skipRecordingThisLaunch();
        void initUsageStats();
        if (url?.startsWith('https://promptspend.com/')) trackEvent({ name: 'opened_from_link' });
      })
      .catch(() => void initUsageStats());
  }, []);
  useEffect(() => {
    trackScreen(pathname);
  }, [pathname]);
  return null;
}

function ThemedTabs() {
  const { isDark, theme } = useMobileTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tabs
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: theme.background },
          tabBarActiveTintColor: theme.accent,
          tabBarHideOnKeyboard: true,
          tabBarInactiveTintColor: theme.mutedText,
          tabBarItemStyle: { minHeight: 58, paddingHorizontal: 0, paddingVertical: 4 },
          tabBarLabelStyle: {
            fontFamily: FONT_FAMILIES.body,
            fontSize: 11,
            fontWeight: '600',
            lineHeight: 13,
          },
          tabBarStyle: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            ...getTabBarNavigatorStyle(),
          },
        }}
      >
        <Tabs.Screen name="index" options={{ href: null }} />
        <Tabs.Screen name="receipt" options={{ href: null, title: 'PromptSpend Receipt' }} />
        <Tabs.Screen name="images" options={{ href: null, title: 'Image prices' }} />
        <Tabs.Screen name="video" options={{ href: null, title: 'Video prices' }} />
        <Tabs.Screen
          name="home"
          options={{
            tabBarAccessibilityLabel: 'Home, Cost Brief',
            tabBarIcon: ({ color, focused, size }) => (
              <Ionicons color={color as string} name={focused ? 'home' : 'home-outline'} size={size} />
            ),
            title: 'Home',
          }}
        />
        <Tabs.Screen
          name="estimate"
          options={{
            tabBarAccessibilityLabel: 'Estimate one model',
            tabBarIcon: ({ color, focused, size }) => (
              <Ionicons
                color={color as string}
                name={focused ? 'calculator' : 'calculator-outline'}
                size={size}
              />
            ),
            title: 'Estimate',
          }}
        />
        <Tabs.Screen
          name="compare"
          options={{
            tabBarAccessibilityLabel: 'Compare up to four models',
            tabBarIcon: ({ color, focused, size }) => (
              <Ionicons color={color as string} name={focused ? 'podium' : 'podium-outline'} size={size} />
            ),
            title: 'Compare',
          }}
        />
        <Tabs.Screen
          name="data"
          options={{
            tabBarAccessibilityLabel: 'Data and Alerts',
            tabBarIcon: ({ color, focused, size }) => (
              <Ionicons color={color as string} name={focused ? 'pulse' : 'pulse-outline'} size={size} />
            ),
            tabBarLabel: ({ color }) => <DataAlertsTabLabel color={color} />,
            title: 'Data & Alerts',
          }}
        />
        <Tabs.Screen
          name="learn"
          options={{
            tabBarAccessibilityLabel: 'Learn about AI costs',
            tabBarIcon: ({ color, focused, size }) => (
              <Ionicons color={color as string} name={focused ? 'book' : 'book-outline'} size={size} />
            ),
            title: 'Learn',
          }}
        />
      </Tabs>
    </>
  );
}

function DataAlertsTabLabel({ color }: { color: ColorValue }) {
  return (
    <AppText
      maxFontSizeMultiplier={1.35}
      ellipsizeMode="tail"
      numberOfLines={1}
      style={{ color, fontSize: 9, fontWeight: '600', lineHeight: 12, textAlign: 'center' }}
    >
      Data &amp; Alerts
    </AppText>
  );
}
