import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { renderEmphasis, type ComparisonRow, type Workload } from '@promptspend/core';
import { buildInsights } from '@promptspend/core/engine/insights';

import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { formatMoney, formatPercent, regional } from '@/lib/format';

const REGIONAL = {
  money: formatMoney,
  percent: formatPercent,
  times: (value: number) => regional(value.toFixed(1)),
};

/** The website's own sentences about this scenario, from the shared core. */
export function ScenarioInsights({
  onLearn,
  revenuePerUser,
  rows,
  workload,
}: {
  onLearn: () => void;
  revenuePerUser: number;
  rows: readonly ComparisonRow[];
  workload: Workload;
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insights = useMemo(
    () => buildInsights(rows, workload, revenuePerUser, REGIONAL),
    [revenuePerUser, rows, workload],
  );
  if (insights.length === 0) return null;
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        What this scenario is telling you
      </Text>
      {insights.map((insight) => (
        <View key={insight.id} style={styles.row}>
          <Text style={styles.marker}>→</Text>
          <Text style={styles.body}>
            {renderEmphasis(insight.text).map((part, index) => (
              <Text
                key={index}
                style={
                  part.emphasis === 'strong'
                    ? styles.strong
                    : part.emphasis === 'em'
                      ? styles.emphasis
                      : undefined
                }
              >
                {part.text}
              </Text>
            ))}
          </Text>
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={onLearn}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>Learn why these costs move</Text>
      </Pressable>
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    card: { backgroundColor: theme.accentSoft, borderRadius: 16, gap: 10, padding: 18 },
    title: { color: theme.text, fontSize: 18, fontWeight: '800', lineHeight: 24 },
    row: { alignItems: 'flex-start', flexDirection: 'row', gap: 8 },
    marker: { color: theme.accent, fontSize: 15, fontWeight: '900' },
    body: { color: theme.text, flex: 1, fontSize: 13, lineHeight: 19 },
    strong: { fontWeight: '700' },
    emphasis: { fontStyle: 'italic' },
    button: {
      alignItems: 'center',
      borderColor: theme.accent,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: 'center',
      marginTop: 2,
      minHeight: 48,
      paddingHorizontal: 14,
    },
    buttonText: { color: theme.accent, fontSize: 13, fontWeight: '800' },
    pressed: { opacity: 0.68 },
  });
}
