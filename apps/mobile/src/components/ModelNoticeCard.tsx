import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import type { ModelNotice } from '@/state/useLaunchState';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { LiveView } from '@/components/Live';

/** What to say when a model someone chose is no longer sold. */
export function modelNoticeText({ dropped, from, origin, to }: ModelNotice): string {
  const parts: string[] = [];
  if (from) {
    parts.push(`${from} is no longer available, so this estimate now uses ${to}.`);
    if (origin === 'saved') parts.push(`Your saved copy still names ${from}.`);
  }
  if (dropped.length > 0) {
    const names = `${dropped.slice(0, -1).join(', ')}${dropped.length > 1 ? ' and ' : ''}${dropped.at(-1)}`;
    parts.push(
      dropped.length === 1
        ? `${names} is no longer available, so it was left out of the comparison.`
        : `${names} are no longer available, so they were left out of the comparison.`,
    );
  }
  return parts.join(' ');
}

export function ModelNoticeCard({
  notice,
  onChoose,
  onDismiss,
}: {
  notice: ModelNotice;
  /** Left out where the screen has no single model to choose. */
  onChoose?: () => void;
  onDismiss: () => void;
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <LiveView style={styles.card}>
      <Text style={styles.text}>{modelNoticeText(notice)}</Text>
      <View style={styles.actions}>
        {onChoose && notice.from && (
          <Pressable
            accessibilityRole="button"
            onPress={onChoose}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>Choose another model</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityHint="Closes this notice and keeps the current model"
          accessibilityRole="button"
          onPress={onDismiss}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>Dismiss</Text>
        </Pressable>
      </View>
    </LiveView>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderColor: theme.warning,
      borderRadius: 14,
      borderWidth: 1,
      gap: 4,
      padding: 16,
    },
    text: { color: theme.text, fontSize: 14, lineHeight: 21 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
    button: { justifyContent: 'center', minHeight: 48 },
    buttonText: { color: theme.accent, fontSize: 14, fontWeight: '800' },
    pressed: { opacity: 0.68 },
  });
}
