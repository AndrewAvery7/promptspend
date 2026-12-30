import { StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** `public/favicon.svg`, 26 units wide: a rounded square and three lines. */
const LINES = [
  { top: 8.5, width: 14 },
  { top: 12.5, width: 10 },
  { top: 16.5, width: 12 },
] as const;

export const BRAND_COLORS = { mark: '#2456E6', word: '#15181D' } as const;

/** The PromptSpend mark, the same drawing as the app icon and the website. */
export function LogoMark({ color, size = 28 }: { color?: string; size?: number }) {
  const { theme } = useMobileTheme();
  const unit = size / 26;
  const ink = color ?? theme.accent;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: size, width: size }}
      testID="logo-mark"
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          { borderColor: ink, borderRadius: 7 * unit, borderWidth: 2 * unit, margin: 0.5 * unit },
        ]}
      />
      {LINES.map((line) => (
        <View
          key={line.top}
          style={{
            backgroundColor: ink,
            borderRadius: unit,
            height: 2 * unit,
            left: 6 * unit,
            position: 'absolute',
            top: line.top * unit,
            width: line.width * unit,
          }}
        />
      ))}
    </View>
  );
}

/**
 * The mark and the two-color name. `fixed` is for pictures that leave the
 * phone: brand colors whatever the theme, and no text scaling.
 */
export function Logo({
  fixed = false,
  markSize = 28,
  textSize = 20,
}: {
  fixed?: boolean;
  markSize?: number;
  textSize?: number;
}) {
  const { theme } = useMobileTheme();
  const accent = fixed ? BRAND_COLORS.mark : theme.accent;
  const word = fixed ? BRAND_COLORS.word : theme.text;
  const text = { fontSize: textSize, fontWeight: '700', lineHeight: Math.round(textSize * 1.3) } as const;
  return (
    <View style={styles.row}>
      <LogoMark color={accent} size={markSize} />
      <Text allowFontScaling={!fixed} style={[text, { color: word }]}>
        Prompt
        <Text allowFontScaling={!fixed} style={[text, { color: accent }]}>
          Spend
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
});
