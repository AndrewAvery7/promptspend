import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { useRouter, type ErrorBoundaryProps } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/AppText';
import { onLateError, reportError } from '@/lib/errorReports';
import { APP_ROUTES } from '@/lib/routes';
import { DurableLaunchStore } from '@/state/durableLaunchStore';
import { useLaunchState } from '@/state/useLaunchState';
import { createMobileTheme, type MobileTheme } from '@/theme/tokens';

const SUPPORT_EMAIL = 'mailto:info@promptspend.com?subject=PromptSpend%20app%20problem';

/**
 * What a person sees instead of a blank screen or a closed app. It uses no
 * saved settings and no provider, since either may be what failed.
 */
function ErrorScreen({
  error,
  onStartFresh,
  onTryAgain,
}: {
  error: Error;
  onStartFresh: () => Promise<void> | void;
  onTryAgain: () => Promise<void> | void;
}) {
  const isDark = useColorScheme() === 'dark';
  const theme = useMemo(() => createMobileTheme(isDark), [isDark]);
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [emailFailed, setEmailFailed] = useState(false);
  useEffect(() => {
    void reportError(error, 'screen');
  }, [error]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.brand}>PromptSpend</Text>
        <Text accessibilityRole="header" style={styles.title}>
          This screen ran into a problem
        </Text>
        <Text style={styles.body}>Your saved scenarios are safe on this device.</Text>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void onTryAgain()}
            style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Try again</Text>
          </Pressable>
          <Pressable
            accessibilityHint="Clears the numbers you were working on, not your saved scenarios"
            accessibilityRole="button"
            onPress={() => void onStartFresh()}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>Start a fresh estimate</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openURL(SUPPORT_EMAIL).catch(() => setEmailFailed(true))}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>Email support</Text>
          </Pressable>
        </View>
        {emailFailed && <Text style={styles.body}>No mail app opened. Write to info@promptspend.com.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

/** For one screen: the tabs stay, and the rest of the app keeps working. */
export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const router = useRouter();
  const { resetScenario } = useLaunchState();
  return (
    <ErrorScreen
      error={error}
      onStartFresh={async () => {
        resetScenario();
        await retry();
        router.navigate(APP_ROUTES.estimate);
      }}
      onTryAgain={retry}
    />
  );
}

/** For the whole app: the working estimate is cleared where it is stored. */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ErrorScreen
      error={error}
      onStartFresh={async () => {
        await clearWorkingEstimate();
        await retry();
      }}
      onTryAgain={retry}
    />
  );
}

/**
 * An error outside any screen, such as in a timer or a tap, reaches no error
 * screen by itself. This takes it from `reportCrashes` and throws it while
 * drawing, so `AppErrorBoundary` shows.
 */
export function LateErrors() {
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => onLateError(setError), []);
  if (error) throw error;
  return null;
}

export async function clearWorkingEstimate(): Promise<void> {
  const store = new DurableLaunchStore(AsyncStorage);
  const { blocked } = await store.load();
  if (blocked) return;
  await store.mutate((state) => ({ ...state, activeDraft: null }));
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    safeArea: { backgroundColor: theme.background, flex: 1 },
    content: { flexGrow: 1, gap: 12, justifyContent: 'center', padding: 24 },
    brand: { color: theme.accent, fontSize: 14, fontWeight: '700', lineHeight: 20 },
    title: { color: theme.text, fontSize: 26, fontWeight: '700', lineHeight: 33 },
    body: { color: theme.mutedText, fontSize: 16, lineHeight: 24 },
    actions: { gap: 10, marginTop: 12 },
    button: {
      alignItems: 'center',
      borderColor: theme.borderStrong,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    primary: { backgroundColor: theme.accent, borderColor: theme.accent },
    primaryText: { color: theme.onAccent, fontSize: 16, fontWeight: '700', lineHeight: 22 },
    buttonText: { color: theme.text, fontSize: 16, fontWeight: '600', lineHeight: 22 },
    pressed: { opacity: 0.7 },
  });
}
