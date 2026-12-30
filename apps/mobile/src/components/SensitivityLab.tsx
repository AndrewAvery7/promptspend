import { useMemo, useState, useEffect, useRef } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { LIMITS, type Model, type Scale } from '@promptspend/core';

import Icon from '@/components/Icon';
import { LiveText } from '@/components/Live';
import { NumericField } from '@/components/NumericField';
import { Button, Card, Pill, Row, useUiStyles } from '@/components/ui';
import { assertNumericDraftsValid } from '@/lib/numericDrafts';
import type { PromptInputState } from '@/lib/promptInput';
import { workloadForModel } from '@/lib/promptInput';
import { evaluateSensitivity, type SensitivityDraft } from '@/lib/sensitivity';
import type { WorkloadState } from '@/state/useLaunchState';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { formatCount, formatGap, formatMoney, formatPercent } from '@/lib/format';

interface SensitivityLabProps {
  batchEnabled: boolean;
  cacheEnabled: boolean;
  cacheSharePercent: number;
  model: Model;
  onApply: (draft: SensitivityDraft) => void;
  promptInputs: PromptInputState;
  pricingDay?: string;
  reasoningMultiplier: number;
  workload: WorkloadState;
}

export function SensitivityLab({
  batchEnabled,
  cacheEnabled,
  cacheSharePercent,
  model,
  onApply,
  promptInputs,
  pricingDay,
  reasoningMultiplier,
  workload,
}: SensitivityLabProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const [open, setOpen] = useState(false);
  const effectiveWorkload = useMemo(
    () => workloadForModel(model, promptInputs, workload),
    [model, promptInputs, workload],
  );
  const baselineDraft = useMemo<SensitivityDraft>(
    () => ({
      conversationsPerDay: workload.conversationsPerDay,
      outputTokens: effectiveWorkload.outputTokens,
      turns: effectiveWorkload.turns,
    }),
    [effectiveWorkload.outputTokens, effectiveWorkload.turns, workload.conversationsPerDay],
  );
  const [draft, setDraft] = useState(baselineDraft);
  const [resetVersion, setResetVersion] = useState(0);
  const priorBaseline = useRef(baselineDraft);
  useEffect(() => {
    const previous = priorBaseline.current;
    // Follow untouched baseline fields; keep the user's independent what-if edits.
    setDraft((current) => ({
      conversationsPerDay:
        current.conversationsPerDay === previous.conversationsPerDay
          ? baselineDraft.conversationsPerDay
          : current.conversationsPerDay,
      turns: current.turns === previous.turns ? baselineDraft.turns : current.turns,
      outputTokens:
        promptInputs.output.mode === 'text' || current.outputTokens === previous.outputTokens
          ? baselineDraft.outputTokens
          : current.outputTokens,
    }));
    priorBaseline.current = baselineDraft;
  }, [baselineDraft, promptInputs.output.mode]);

  const scale: Scale = useMemo(
    () => ({
      conversationsPerDay: workload.conversationsPerDay,
      monthlyActiveUsers: workload.monthlyActiveUsers,
      revenuePerUserPerMonth: workload.revenuePerUserPerMonth,
    }),
    [workload.conversationsPerDay, workload.monthlyActiveUsers, workload.revenuePerUserPerMonth],
  );
  const result = useMemo(
    () =>
      evaluateSensitivity(model, effectiveWorkload, scale, draft, {
        ...(pricingDay ? { asOf: new Date(`${pricingDay}T12:00:00Z`) } : {}),
        cachedInputShare: cacheEnabled ? cacheSharePercent / 100 : 0,
        reasoningMultiplier,
        useBatchApi: batchEnabled,
      }),
    [
      batchEnabled,
      cacheEnabled,
      cacheSharePercent,
      draft,
      effectiveWorkload,
      model,
      reasoningMultiplier,
      scale,
      pricingDay,
    ],
  );
  const changed =
    draft.conversationsPerDay !== baselineDraft.conversationsPerDay ||
    draft.outputTokens !== baselineDraft.outputTokens ||
    draft.turns !== baselineDraft.turns;
  const outputIsPasted = promptInputs.output.mode === 'text';

  const applyPreset = (preset: 'baseline' | 'launch' | 'lean' | 'long') => {
    // An explicit preview reset also clears incomplete text, even when its last
    // accepted number already matches the baseline. Do not reset main inputs.
    setResetVersion((value) => value + 1);
    if (preset === 'baseline') setDraft(baselineDraft);
    if (preset === 'launch') {
      setDraft({ ...baselineDraft, conversationsPerDay: Math.round(baselineDraft.conversationsPerDay * 2) });
    }
    if (preset === 'lean') {
      setDraft({
        ...baselineDraft,
        outputTokens: outputIsPasted
          ? baselineDraft.outputTokens
          : Math.max(1, Math.round(baselineDraft.outputTokens * 0.75)),
      });
    }
    if (preset === 'long') {
      setDraft({
        ...baselineDraft,
        outputTokens: outputIsPasted
          ? baselineDraft.outputTokens
          : Math.round(baselineDraft.outputTokens * 1.25),
        turns: baselineDraft.turns + 2,
      });
    }
  };

  const apply = () => {
    try {
      assertNumericDraftsValid();
      onApply(draft);
    } catch (error) {
      Alert.alert(
        'Check these numbers',
        error instanceof Error ? error.message : 'Finish the numbers before using them.',
      );
    }
  };

  return (
    <Card flush>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={({ pressed }) => [ui.row, pressed && ui.rowPressed]}
        testID="sensitivity-lab"
      >
        <Icon color={theme.accent} name="options-outline" size={22} />
        <View style={ui.flex}>
          <Text style={ui.rowTitle}>What if…?</Text>
          <Text style={ui.note}>Try more traffic or shorter answers without changing your estimate.</Text>
        </View>
        <Icon color={theme.mutedText} name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </Pressable>
      {open && (
        <View style={[ui.rowLine, styles.body]}>
          <View style={styles.pills}>
            {(
              [
                ['launch', 'Twice the traffic'],
                ['lean', 'Shorter answers'],
                ['long', 'Longer chats'],
              ] as const
            ).map(([id, label]) => (
              <Pill key={id} label={label} onPress={() => applyPreset(id)} />
            ))}
          </View>
          <NumericField
            key={`traffic-${resetVersion}`}
            accessibilityHint="Tries a different number of conversations without changing your estimate"
            label="New conversations per day"
            max={LIMITS.conversationsPerDay[1]}
            onChange={(value) => setDraft((current) => ({ ...current, conversationsPerDay: value }))}
            suffix="a day"
            value={draft.conversationsPerDay}
          />
          {outputIsPasted ? (
            <Text style={ui.note}>
              Answers stay at {formatCount(draft.outputTokens)} tokens, counted from the text you pasted.
            </Text>
          ) : (
            <NumericField
              key={`output-${resetVersion}`}
              accessibilityHint="Tries a different answer length without changing your estimate"
              label="New answer length"
              max={LIMITS.outputTokens[1]}
              onChange={(value) => setDraft((current) => ({ ...current, outputTokens: value }))}
              suffix="tokens"
              value={draft.outputTokens}
            />
          )}
          <NumericField
            key={`turns-${resetVersion}`}
            accessibilityHint="Tries a different number of turns without changing your estimate"
            label="New turns"
            max={LIMITS.turns[1]}
            min={LIMITS.turns[0]}
            onChange={(value) => setDraft((current) => ({ ...current, turns: value }))}
            suffix="turns"
            value={draft.turns}
          />
          <View style={styles.result}>
            <Row
              first
              title="A month"
              value={formatMoney(result.preview.perMonth)}
              valueNote={`now ${formatMoney(result.baseline.perMonth)}`}
            />
            <Row
              title="A year"
              value={formatMoney(result.preview.perYear)}
              valueNote={`now ${formatMoney(result.baseline.perYear)}`}
            />
            <Row
              title="A conversation"
              value={formatMoney(result.preview.perConversation)}
              valueNote={`now ${formatMoney(result.baseline.perConversation)}`}
            />
          </View>
          <LiveText
            quiet
            style={[
              ui.body,
              result.monthlyDelta !== 0 && {
                color: result.monthlyDelta > 0 ? theme.warning : theme.savings,
              },
            ]}
          >
            {result.monthlyDelta === 0
              ? 'Same cost as your estimate.'
              : `${formatGap(result.preview.perMonth, result.baseline.perMonth)} ${result.monthlyDelta > 0 ? 'more' : 'less'} a month${
                  result.percentDelta === null ? '' : ` (${formatPercent(Math.abs(result.percentDelta), 1)})`
                }`}
          </LiveText>
          <View style={styles.actions}>
            <Button
              accessibilityHint="Puts these numbers back to your estimate"
              label="Start over"
              onPress={() => applyPreset('baseline')}
              style={ui.flex}
            />
            <Button
              accessibilityHint="Changes your estimate to these numbers"
              disabled={!changed}
              label="Use these numbers"
              onPress={apply}
              style={ui.flex}
            />
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { gap: 10, padding: 16 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  result: { marginHorizontal: -16 },
  actions: { flexDirection: 'row', gap: 8 },
});
