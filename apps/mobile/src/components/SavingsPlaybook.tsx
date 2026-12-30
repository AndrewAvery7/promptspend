import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { LiveText } from '@/components/Live';
import { Button, Card, useUiStyles } from '@/components/ui';
import { type ComparisonRow, type Model, type Scale } from '@promptspend/core';

import type { PromptInputState } from '@/lib/promptInput';
import { workloadForModel } from '@/lib/promptInput';
import { buildSavingsPlaybook, type SavingsLever } from '@/lib/savingsPlaybook';
import type { WorkloadState } from '@/state/useLaunchState';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { formatMoney, formatPercent } from '@/lib/format';

interface SavingsPlaybookProps {
  /** The day the rest of the screen is priced on. */
  asOf: Date;
  batchEnabled: boolean;
  cacheEnabled: boolean;
  cacheSharePercent: number;
  comparisonRows: readonly ComparisonRow[];
  model: Model;
  onApply: (lever: SavingsLever) => void;
  promptInputs: PromptInputState;
  reasoningMultiplier: number;
  /** Open from the start where there is room for it. */
  startOpen?: boolean;
  workload: WorkloadState;
}

export function SavingsPlaybook({
  asOf,
  batchEnabled,
  cacheEnabled,
  cacheSharePercent,
  comparisonRows,
  model,
  onApply,
  promptInputs,
  reasoningMultiplier,
  startOpen = false,
  workload,
}: SavingsPlaybookProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const [open, setOpen] = useState(startOpen);
  const [expanded, setExpanded] = useState(false);
  const scale: Scale = useMemo(
    () => ({
      conversationsPerDay: workload.conversationsPerDay,
      monthlyActiveUsers: workload.monthlyActiveUsers,
      revenuePerUserPerMonth: workload.revenuePerUserPerMonth,
    }),
    [workload.conversationsPerDay, workload.monthlyActiveUsers, workload.revenuePerUserPerMonth],
  );
  const effectiveWorkload = useMemo(
    () => workloadForModel(model, promptInputs, workload),
    [model, promptInputs, workload],
  );
  const levers = useMemo(
    () =>
      buildSavingsPlaybook({
        comparisonRows,
        model,
        options: {
          asOf,
          cachedInputShare: cacheEnabled ? cacheSharePercent / 100 : 0,
          reasoningMultiplier,
          useBatchApi: batchEnabled,
        },
        scale,
        workload: effectiveWorkload,
      }),
    [
      asOf,
      batchEnabled,
      cacheEnabled,
      cacheSharePercent,
      comparisonRows,
      effectiveWorkload,
      model,
      reasoningMultiplier,
      scale,
    ],
  );

  if (levers.length === 0) return null;
  const visibleLevers = expanded ? levers : levers.slice(0, 3);
  const count = `${levers.length} ${levers.length === 1 ? 'way' : 'ways'} to cut this cost`;
  const most = `up to ${formatMoney(levers[0]!.monthlySavings)} a month`;

  return (
    <Card flush>
      <Pressable
        accessibilityLabel={`${count}, ${most}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={({ pressed }) => [ui.row, pressed && ui.rowPressed]}
        testID="savings-playbook"
      >
        <Icon color={theme.savings} name="trending-down-outline" size={22} />
        <View style={ui.flex}>
          <Text style={ui.rowTitle}>{count}</Text>
          <Text style={ui.note}>
            {most[0]!.toUpperCase()}
            {most.slice(1)}. Biggest saving first.
          </Text>
        </View>
        <Icon color={theme.mutedText} name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </Pressable>
      {open &&
        visibleLevers.map((lever) => {
          const blocked = lever.kind === 'output' && promptInputs.output.mode === 'text';
          return (
            <View key={lever.id} style={[ui.rowLine, styles.lever]}>
              <View style={styles.head}>
                <Text style={[ui.rowTitle, ui.flex]}>{lever.title}</Text>
                <Text
                  accessibilityLabel={`Saves ${formatMoney(lever.monthlySavings)} a month`}
                  style={[ui.rowNumber, { color: theme.savings }]}
                >
                  −{formatMoney(lever.monthlySavings)}
                </Text>
              </View>
              <Text style={ui.note}>
                {lever.basis} That is {formatPercent(lever.percentSavings)} less, or{' '}
                {formatMoney(lever.annualSavings)} a year.
              </Text>
              <Text style={ui.note}>{lever.caution}</Text>
              {blocked && (
                <LiveText accessibilityRole="alert" style={[ui.note, { color: theme.warning }]}>
                  Your answer is pasted text. Switch to Type counts first to try this.
                </LiveText>
              )}
              <Button
                accessibilityHint="Changes the estimate. You can change it back."
                accessibilityLabel={`${lever.kind === 'model' ? 'Use this model' : 'Try it'}: ${lever.title}`}
                disabled={blocked}
                kind="plain"
                label={lever.kind === 'model' ? 'Use this model' : 'Try it'}
                onPress={() => onApply(lever)}
                style={styles.button}
              />
            </View>
          );
        })}
      {open && levers.length > 3 && (
        <View style={ui.rowLine}>
          <Button
            accessibilityState={{ expanded }}
            kind="plain"
            label={
              expanded
                ? 'Show the top three'
                : `Show ${levers.length - 3} more ${levers.length === 4 ? 'idea' : 'ideas'}`
            }
            onPress={() => setExpanded((current) => !current)}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  lever: { gap: 4, padding: 16, paddingBottom: 4 },
  head: { flexDirection: 'row', gap: 12 },
  button: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
