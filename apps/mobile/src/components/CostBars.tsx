import { StyleSheet, View } from 'react-native';

import { useMobileTheme } from '@/theme/useMobileTheme';

/** How a cost compares with the most expensive one beside it. The figure next to it says it in words. */
export function CostBar({ best, colors, length }: { best: boolean; colors?: BarColors; length: number }) {
  const { theme } = useMobileTheme();
  const { accent, savings, track } = colors ?? {
    accent: theme.accent,
    savings: theme.savings,
    track: theme.border,
  };
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.track, { backgroundColor: track }]}
    >
      <View
        style={[
          styles.fill,
          { backgroundColor: best ? savings : accent, width: `${barPercent(length)}%` },
        ]}
      />
    </View>
  );
}

export interface BarColors {
  accent: string;
  savings: string;
  track: string;
}

/** Never so short that it disappears, never longer than the track. */
export function barPercent(length: number): number {
  return Number.isFinite(length) ? Math.min(100, Math.max(2, length * 100)) : 2;
}

/** What a cost is made of: input first, then output. */
export function SplitBar({ inputColor, outputColor, share }: { inputColor?: string; outputColor?: string; share: number }) {
  const { theme } = useMobileTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.track, styles.split]}
    >
      <View style={{ backgroundColor: inputColor ?? theme.information, flex: share }} />
      <View style={{ backgroundColor: outputColor ?? theme.savings, flex: 1 - share }} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: 4, height: 8, overflow: 'hidden', width: '100%' },
  fill: { borderRadius: 4, height: 8 },
  split: { flexDirection: 'row', gap: 2 },
});
