import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { CostBreakdown, Model, ScaledCost } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { CountryBadge } from '@/components/CountryBadge';
import { SplitBar } from '@/components/CostBars';
import Icon from '@/components/Icon';
import { LiveView } from '@/components/Live';
import { Sheet } from '@/components/Sheet';
import { Button, Card, useLargeText, useUiStyles } from '@/components/ui';
import { formatCount, formatMoney, formatPercent } from '@/lib/format';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

interface EstimateResultProps {
  breakdown: CostBreakdown;
  country?: string | null;
  model: Model;
  scaled: ScaledCost;
}

/** The share of a bill that is input, with the monthly money on each side. */
export function monthlySplit({ breakdown, scaled }: Pick<EstimateResultProps, 'breakdown' | 'scaled'>) {
  const share =
    breakdown.total > 0 ? (breakdown.inputCost + breakdown.cacheWriteCost) / breakdown.total : 0.5;
  return { input: scaled.perMonth * share, output: scaled.perMonth * (1 - share), share };
}

/** Input and output as one bar, with what each comes to. */
export function CostSplit(props: Pick<EstimateResultProps, 'breakdown' | 'scaled'>) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const { input, output, share } = monthlySplit(props);
  return (
    <View
      accessibilityLabel={`Input ${formatMoney(input)} a month, output ${formatMoney(output)} a month`}
      accessible
      style={styles.split}
    >
      <SplitBar share={share} />
      <View style={styles.splitWords}>
        <Text style={[ui.note, { color: theme.information }]}>Input {formatMoney(input)}</Text>
        <Text style={[ui.note, { color: theme.savings }]}>Output {formatMoney(output)}</Text>
      </View>
    </View>
  );
}

/** Per conversation, day, year and user, two to a line. */
export function CostFigures({
  breakdown,
  scaled,
  withDay = true,
}: Pick<EstimateResultProps, 'breakdown' | 'scaled'> & { withDay?: boolean }) {
  const figures: [string, string][] = [
    ['Per conversation', formatMoney(breakdown.total)],
    ...(withDay ? [['Per day', formatMoney(scaled.perDay)] as [string, string]] : []),
    ['Per year', formatMoney(scaled.perYear)],
    ['Per user', formatMoney(scaled.costPerUser)],
    ...(scaled.margin !== null
      ? [['Margin after AI', formatPercent(scaled.margin, 1)] as [string, string]]
      : []),
  ];
  return (
    <View style={styles.figures}>
      {figures.map(([label, value]) => (
        <Figure key={label} label={label} value={value} />
      ))}
    </View>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  const ui = useUiStyles();
  const stacked = useLargeText();
  return (
    <View
      accessibilityLabel={`${label}, ${value}`}
      accessible
      style={[styles.figure, stacked && styles.figureStacked]}
    >
      <Text style={ui.rowNumber}>{value}</Text>
      <Text style={ui.note}>{label}</Text>
    </View>
  );
}

/** Things that change how far to trust the figure. They stay on the page, not behind a tap. */
export function CostWarnings({ breakdown }: { breakdown: CostBreakdown }) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const all = [...breakdown.warnings, ...breakdown.notIncluded];
  return all.map((warning) => (
    <LiveView accessibilityRole="alert" key={warning} style={styles.warning}>
      <Icon color={theme.warning} name="alert-circle-outline" size={18} />
      <Text style={[ui.note, ui.flex, { color: theme.warning }]}>
        {breakdown.notIncluded.includes(warning) ? 'Not included: ' : ''}
        {warning}
      </Text>
    </LiveView>
  ));
}

/** Every step from tokens to the monthly figure. */
export function CostMath({ breakdown, scaled }: Pick<EstimateResultProps, 'breakdown' | 'scaled'>) {
  const ui = useUiStyles();
  const { input, output } = monthlySplit({ breakdown, scaled });
  const lines: [string, string][] = [
    ['Input tokens in one conversation', formatCount(breakdown.inputTokens)],
    ['Output tokens in one conversation', formatCount(breakdown.outputTokens)],
    ...(breakdown.billedOutputTokens !== breakdown.outputTokens
      ? [['Output tokens billed', formatCount(breakdown.billedOutputTokens)] as [string, string]]
      : []),
    ['Input cost', formatMoney(breakdown.inputCost)],
    ...(breakdown.cacheWriteCost > 0
      ? [['Cache write cost', formatMoney(breakdown.cacheWriteCost)] as [string, string]]
      : []),
    ['Output cost', formatMoney(breakdown.outputCost)],
    ['Input, a month', formatMoney(input)],
    ['Output, a month', formatMoney(output)],
  ];
  return (
    <View style={styles.math}>
      {lines.map(([label, value]) => (
        <View accessibilityLabel={`${label}, ${value}`} accessible key={label} style={styles.mathLine}>
          <Text style={[ui.note, ui.flex]}>{label}</Text>
          <Text style={ui.rowNumber}>{value}</Text>
        </View>
      ))}
      {breakdown.assumptions.map((assumption) => (
        <Text key={assumption} style={ui.note}>
          · {assumption}
        </Text>
      ))}
    </View>
  );
}

/** Everything behind the big number. */
export function EstimateResult({ breakdown, country, model, scaled }: EstimateResultProps) {
  const { theme } = useMobileTheme();
  const total = useMemo(() => createTotalStyles(theme), [theme]);
  const ui = useUiStyles();
  const [math, setMath] = useState(false);
  return (
    <Card>
      <View
        accessibilityLabel={`${formatMoney(scaled.perMonth)} per month, ${model.displayName}`}
        accessibilityRole="summary"
        accessible
      >
        <Text style={ui.rowTitle}>{model.displayName}</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={total.amount}>
          {formatMoney(scaled.perMonth)}
        </Text>
        <Text style={ui.body}>a month</Text>
      </View>
      <CostSplit breakdown={breakdown} scaled={scaled} />
      <CostFigures breakdown={breakdown} scaled={scaled} />
      <Button
        accessibilityState={{ expanded: math }}
        kind="plain"
        label={math ? 'Hide the math' : 'Show the math'}
        onPress={() => setMath((current) => !current)}
      />
      {math && <CostMath breakdown={breakdown} scaled={scaled} />}
      <CountryBadge country={country} />
    </Card>
  );
}

export function EstimateDetails({ onClose, ...props }: EstimateResultProps & { onClose: () => void }) {
  return (
    <Sheet onClose={onClose} prices title="Behind this cost" visible>
      <ScrollView contentContainerStyle={styles.sheet}>
        <EstimateResult {...props} />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: 20, paddingTop: 4 },
  split: { gap: 6 },
  splitWords: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  figure: { width: '50%' },
  figureStacked: { width: '100%' },
  warning: { alignItems: 'flex-start', flexDirection: 'row', gap: 8 },
  math: { gap: 8 },
  mathLine: { alignItems: 'center', flexDirection: 'row', gap: 12 },
});

function createTotalStyles(theme: MobileTheme) {
  return StyleSheet.create({
    amount: {
      color: theme.text,
      fontSize: 44,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      letterSpacing: -1.5,
      lineHeight: 54,
    },
  });
}
