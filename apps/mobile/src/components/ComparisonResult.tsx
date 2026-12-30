import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Catalog, ComparisonRow } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { CostBar } from '@/components/CostBars';
import { CountryBadge } from '@/components/CountryBadge';
import { CostFigures, CostMath, CostSplit, CostWarnings } from '@/components/EstimateResult';
import Icon from '@/components/Icon';
import { Button, Card, useLargeText, useUiStyles } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** "DeepSeek is cheapest", and by how much. */
export function ComparisonHeadline({ rows }: { rows: readonly ComparisonRow[] }) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const ui = useUiStyles();
  const cheapest = rows[0];
  const dearest = rows[rows.length - 1];
  if (!cheapest || !dearest) {
    return (
      <View style={styles.headline}>
        <Text accessibilityRole="header" style={styles.headlineText}>
          Pick models to compare
        </Text>
        <Text style={ui.body}>Choose up to four. Each one is priced for the same conversation.</Text>
      </View>
    );
  }
  const gap = dearest.scaled.perMonth - cheapest.scaled.perMonth;
  return (
    <View style={styles.headline}>
      <Text accessibilityRole="header" style={styles.headlineText}>
        {cheapest.model.displayName} is cheapest
      </Text>
      <Text style={ui.body}>
        {rows.length < 2
          ? `${formatMoney(cheapest.scaled.perMonth)} a month. Add another model to compare it with.`
          : `${formatMoney(gap)} a month less than ${dearest.model.displayName}, same work`}
      </Text>
    </View>
  );
}

/** Ranked bars. Tapping one opens what is behind its figure. */
export function ComparisonResult({
  catalog,
  onChange,
  rows,
}: {
  catalog: Catalog;
  onChange?: () => void;
  rows: readonly ComparisonRow[];
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const ui = useUiStyles();
  const stacked = useLargeText();
  const [openId, setOpenId] = useState<string | null>(null);
  const [mathId, setMathId] = useState<string | null>(null);
  const most = rows[rows.length - 1]?.scaled.perMonth ?? 0;
  if (rows.length === 0) return null;

  return (
    <View style={styles.list}>
      <View style={styles.captions}>
        <Text style={ui.note}>Ranked by cost a month</Text>
        <Text style={ui.note}>vs. cheapest</Text>
      </View>
      <Card flush>
        {rows.map((row, index) => {
          const { breakdown, model, scaled } = row;
          const open = openId === model.id;
          const versus = row.isCheapest ? 'Cheapest' : `+${formatMoney(row.deltaPerMonth)}`;
          const company = catalog.providerName(model);
          return (
            <View key={model.id} style={index > 0 && styles.line}>
              <Pressable
                accessibilityHint={open ? 'Hides what is behind this cost' : 'Shows what is behind this cost'}
                accessibilityLabel={`${index + 1}, ${model.displayName}, ${company}, ${formatMoney(scaled.perMonth)} a month, ${
                  row.isCheapest ? 'cheapest' : `${formatMoney(row.deltaPerMonth)} more than the cheapest`
                }`}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setOpenId(open ? null : model.id)}
                style={({ pressed }) => [styles.row, pressed && ui.rowPressed]}
              >
                <View style={[styles.rowTop, stacked && styles.rowStacked]}>
                  <Text style={styles.rank}>{index + 1}</Text>
                  <View style={stacked ? undefined : ui.flex}>
                    <Text style={ui.rowTitle}>{model.displayName}</Text>
                    <Text style={ui.note}>{company}</Text>
                  </View>
                  <View style={stacked ? undefined : ui.rowValue}>
                    <Text style={styles.price}>{formatMoney(scaled.perMonth)}</Text>
                    <Text style={[ui.note, row.isCheapest && styles.cheapest]}>{versus}</Text>
                  </View>
                </View>
                <View style={styles.barRow}>
                  <View style={ui.flex}>
                    <CostBar best={row.isCheapest} length={most > 0 ? scaled.perMonth / most : 0} />
                  </View>
                  <Icon color={theme.mutedText} name={open ? 'chevron-up' : 'chevron-down'} size={16} />
                </View>
              </Pressable>
              {(open || breakdown.warnings.length + breakdown.notIncluded.length > 0) && (
                <View style={styles.more}>
                  <CostWarnings breakdown={breakdown} />
                  {open && (
                    <>
                      <CostSplit breakdown={breakdown} scaled={scaled} />
                      <CostFigures breakdown={breakdown} scaled={scaled} withDay={false} />
                      <Button
                        accessibilityState={{ expanded: mathId === model.id }}
                        kind="plain"
                        label={mathId === model.id ? 'Hide the math' : 'Show the math'}
                        onPress={() => setMathId((id) => (id === model.id ? null : model.id))}
                      />
                      {mathId === model.id && <CostMath breakdown={breakdown} scaled={scaled} />}
                      <CountryBadge country={catalog.provider(model)?.country} />
                    </>
                  )}
                </View>
              )}
            </View>
          );
        })}
        {onChange && (
          <View style={styles.line}>
            <Button icon="add" kind="plain" label="Change models" onPress={onChange} style={styles.change} />
          </View>
        )}
      </Card>
    </View>
  );
}

/** Said wherever a cheaper model is offered: price is not quality. */
export function QualityNote() {
  const ui = useUiStyles();
  return <Text style={ui.note}>Cheaper models can be weaker. Try your own prompts before switching.</Text>;
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    headline: { gap: 2 },
    headlineText: { color: theme.text, fontSize: 20, fontWeight: '700', lineHeight: 26 },
    list: { gap: 8 },
    captions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    line: { borderTopColor: theme.border, borderTopWidth: 1 },
    row: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
    rowTop: { flexDirection: 'row', gap: 12 },
    rowStacked: { flexDirection: 'column', gap: 2 },
    rank: { color: theme.mutedText, fontSize: 16, lineHeight: 22, minWidth: 12 },
    price: {
      color: theme.text,
      fontSize: 18,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      lineHeight: 22,
    },
    cheapest: { color: theme.savings, fontWeight: '600' },
    change: { alignSelf: 'flex-start' },
    barRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    more: { gap: 12, paddingBottom: 16, paddingHorizontal: 16 },
  });
}
