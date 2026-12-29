import Ionicons from '@expo/vector-icons/Ionicons';
import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { Keyboard, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText as Text } from './AppText';
import { ensureRolloutGroup } from '@/lib/appUpdates';
import { TAB_BAR_MIN_HEIGHT } from '@/lib/tabBarLayout';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { LiveView } from '@/components/Live';

/**
 * Offers a downloaded update straight away instead of on the launch after
 * next. It never restarts by itself, and it waits while the keyboard is open:
 * a restart clears pasted text, which is never saved.
 */
export function UpdateReadyBar() {
  const { isUpdatePending } = Updates.useUpdates();
  const { theme } = useMobileTheme();
  const insets = useSafeAreaInsets();
  const [typing, setTyping] = useState(() => Keyboard.isVisible());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    void ensureRolloutGroup();
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  if (!isUpdatePending || typing || dismissed) return null;
  return (
    <LiveView
      style={{
        alignItems: 'center',
        backgroundColor: theme.surfaceRaised,
        borderColor: theme.borderStrong,
        borderRadius: 14,
        borderWidth: 1,
        bottom: insets.bottom + TAB_BAR_MIN_HEIGHT + 8,
        flexDirection: 'row',
        left: 16,
        maxWidth: 560,
        paddingLeft: 16,
        position: 'absolute',
        right: 16,
      }}
    >
      <Text style={{ color: theme.text, flex: 1, fontSize: 14, lineHeight: 20, paddingVertical: 12 }}>
        An improved version is ready
      </Text>
      <Pressable
        accessibilityHint="Restarts the app. Saved scenarios stay; pasted text is cleared."
        accessibilityRole="button"
        onPress={() => void Updates.reloadAsync().catch(() => setDismissed(true))}
        style={({ pressed }) => ({
          justifyContent: 'center',
          minHeight: 48,
          opacity: pressed ? 0.65 : 1,
          paddingHorizontal: 12,
        })}
      >
        <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '600', lineHeight: 20 }}>Restart</Text>
      </Pressable>
      <Pressable
        accessibilityLabel="Not now"
        accessibilityRole="button"
        onPress={() => setDismissed(true)}
        style={{ alignItems: 'center', justifyContent: 'center', minHeight: 48, minWidth: 48 }}
      >
        <Ionicons color={theme.mutedText} name="close" size={20} />
      </Pressable>
    </LiveView>
  );
}
