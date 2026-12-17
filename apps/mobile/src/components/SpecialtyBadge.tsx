import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { specialtyInfo, type Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

/**
 * The group badge on a specialized model (healthcare, legal, life sciences,
 * cybersecurity), matching the website's. An unknown group from a newer
 * catalog still gets a plain "Specialized" badge, so an installed app never
 * hides one.
 */
export function SpecialtyBadge({ model }: { model: Pick<Model, 'specialty'> }) {
  const { theme } = useMobileTheme();
  const info = specialtyInfo(model);
  const color =
    info && info.id in theme.specialty
      ? theme.specialty[info.id as keyof MobileTheme['specialty']]
      : theme.mutedText;
  const styles = useMemo(() => createStyles(theme, color), [theme, color]);
  if (!info) return null;
  return (
    <View
      accessibilityLabel={`Specialized model: ${info.label}`}
      accessibilityRole="text"
      style={styles.badge}
    >
      <Text style={styles.text}>{info.label.toUpperCase()}</Text>
    </View>
  );
}

function createStyles(theme: MobileTheme, color: string) {
  return StyleSheet.create({
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: theme.surface,
      borderColor: color,
      borderRadius: 999,
      borderWidth: 1,
      marginTop: 4,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    text: { color, fontSize: 10, fontWeight: '700', letterSpacing: 0.5, lineHeight: 14 },
  });
}
