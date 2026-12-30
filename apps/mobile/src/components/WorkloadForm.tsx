import { Children, useMemo, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { LIMITS, SUGGESTED_CACHE_SHARE, type Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { LiveView } from '@/components/Live';
import { NumericField } from '@/components/NumericField';
import { PromptInputField } from '@/components/PromptInputField';
import { Sheet } from '@/components/Sheet';
import { Button, Card, QuietSwitch, Row, SectionTitle, useLargeText, useUiStyles } from '@/components/ui';
import { isExactCount, promptFieldTokens, type PromptFieldKey } from '@/lib/promptInput';
import { trackEvent } from '@/lib/usageStats';
import { useLaunchState, type WorkloadState } from '@/state/useLaunchState';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

const FIELDS = [
  {
    hint: 'Typical number of tokens in the system instructions sent with each request',
    id: 'system',
    label: 'System prompt',
    max: LIMITS.systemTokens[1],
    note: 'Your instructions',
    placeholder: 'Paste your real system prompt…',
    workload: 'systemTokens',
  },
  {
    hint: 'Typical number of tokens in each new user message',
    id: 'user',
    label: 'User message',
    max: LIMITS.userTokens[1],
    note: 'Each question',
    placeholder: 'Paste a typical question…',
    workload: 'userTokens',
  },
  {
    hint: 'Typical number of tokens generated in each model response',
    id: 'output',
    label: 'Model response',
    max: LIMITS.outputTokens[1],
    note: 'Each answer',
    placeholder: 'Paste a typical answer, if you have one…',
    workload: 'outputTokens',
  },
] as const satisfies readonly {
  hint: string;
  id: PromptFieldKey;
  label: string;
  max: number;
  note: string;
  placeholder: string;
  workload: keyof WorkloadState;
}[];

function useWorkloadUpdate() {
  const { setWorkload } = useLaunchState();
  return (key: keyof WorkloadState, value: number) =>
    setWorkload((current) => ({ ...current, [key]: value }));
}

/** What one conversation is made of, as numbers or as the real text. */
export function ConversationCard({ model, startPasting = false }: { model: Model; startPasting?: boolean }) {
  const ui = useUiStyles();
  const {
    clearRestoredPasteNotice,
    promptInputs,
    restoredPasteFields,
    setPromptInputs,
    setWorkload,
    workload,
  } = useLaunchState();
  const update = useWorkloadUpdate();
  const largeText = useLargeText();
  const stacked = useWindowDimensions().width < 350 || largeText;
  // Null until somebody chooses: then the link that opened the screen decides.
  const [boxes, setBoxes] = useState<boolean | null>(null);
  const pasting = (boxes ?? startPasting) || FIELDS.some(({ id }) => promptInputs[id].mode === 'text');

  const switchTo = (next: 'counts' | 'text') => {
    trackEvent({ name: 'input_mode', mode: next === 'text' ? 'text' : 'tokens' });
    clearRestoredPasteNotice();
    setBoxes(next === 'text');
    // A box left empty keeps the number already there, so switching never makes a bill of nothing.
    setPromptInputs((current) => {
      const field = (id: PromptFieldKey) => ({
        ...current[id],
        mode: next === 'text' && current[id].text ? ('text' as const) : ('tokens' as const),
      });
      return { output: field('output'), system: field('system'), user: field('user') };
    });
  };

  const typeText = (id: PromptFieldKey, key: keyof WorkloadState, text: string) => {
    clearRestoredPasteNotice();
    setBoxes(true);
    setPromptInputs((current) => ({
      ...current,
      [id]: { ...current[id], mode: text ? 'text' : 'tokens', text },
    }));
    if (text) {
      const tokens = promptFieldTokens({ mode: 'text', text }, workload[key], model);
      setWorkload((current) => ({ ...current, [key]: tokens }));
    }
  };

  return (
    <View style={ui.section}>
      <View style={stacked ? sheet.headStacked : sheet.head}>
        <View style={stacked ? undefined : ui.flex}>
          <SectionTitle title="One conversation" />
        </View>
        <View style={stacked ? undefined : sheet.headSwitch}>
          <QuietSwitch
            label="How to describe it"
            onChange={switchTo}
            options={[
              { id: 'counts', label: 'Type counts' },
              { id: 'text', label: 'Paste text' },
            ]}
            role="radio"
            value={pasting ? 'text' : 'counts'}
          />
        </View>
      </View>
      {restoredPasteFields.length > 0 && (
        <LiveView accessibilityRole="alert">
          <Card>
            <Text style={ui.rowTitle}>Pasted text is never saved</Text>
            <Text style={ui.note}>
              This saved estimate used pasted text for {restoredPasteFields.join(', ')}. Only the counts came
              back. Paste again to count from the text.
            </Text>
            <Button
              accessibilityLabel="Dismiss restored text notice"
              kind="plain"
              label="Dismiss"
              onPress={clearRestoredPasteNotice}
            />
          </Card>
        </LiveView>
      )}
      <FieldCard>
        {FIELDS.map((field) => (
          <PromptInputField
            accessibilityHint={field.hint}
            input={promptInputs[field.id]}
            key={field.id}
            label={field.label}
            max={field.max}
            modelName={model.displayName}
            note={field.note}
            numericValue={workload[field.workload]}
            onNumericChange={(value) => update(field.workload, value)}
            onTextChange={(text) => typeText(field.id, field.workload, text)}
            pasting={pasting}
            placeholder={field.placeholder}
            tokenEstimate={promptFieldTokens(promptInputs[field.id], workload[field.workload], model)}
            tokensExact={isExactCount(promptInputs[field.id], model)}
          />
        ))}
        <NumericField
          accessibilityHint="Number of back-and-forth turns in one conversation. Each turn sends the earlier ones again, so long conversations cost more."
          label="Turns per conversation"
          max={LIMITS.turns[1]}
          min={LIMITS.turns[0]}
          note="Back-and-forth"
          onChange={(value) => update('turns', value)}
          suffix="turns"
          value={workload.turns}
        />
      </FieldCard>
    </View>
  );
}

export function TrafficCard() {
  const ui = useUiStyles();
  const { workload } = useLaunchState();
  const update = useWorkloadUpdate();
  return (
    <View style={ui.section}>
      <SectionTitle title="Your traffic" />
      <FieldCard>
        <NumericField
          accessibilityHint="Expected number of complete AI conversations per day"
          label="Conversations per day"
          max={LIMITS.conversationsPerDay[1]}
          onChange={(value) => update('conversationsPerDay', value)}
          suffix="a day"
          value={workload.conversationsPerDay}
        />
        <NumericField
          accessibilityHint="Number of users active in a typical month"
          label="Monthly active users"
          max={LIMITS.monthlyActiveUsers[1]}
          min={LIMITS.monthlyActiveUsers[0]}
          onChange={(value) => update('monthlyActiveUsers', value)}
          suffix="users"
          value={workload.monthlyActiveUsers}
        />
        <NumericField
          accessibilityHint="What one user pays you in a month. Used only to work out your margin."
          label="Price per user"
          max={LIMITS.revenuePerUserPerMonth[1]}
          note="What you charge a month"
          onChange={(value) => update('revenuePerUserPerMonth', value)}
          step={0.01}
          suffix="USD"
          value={workload.revenuePerUserPerMonth}
        />
      </FieldCard>
    </View>
  );
}

/** Fields in one card with a line between them. */
export function FieldCard({ children }: { children: ReactNode }) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <Card flush>
      {Children.toArray(children).map((child, index) => (
        <View key={index} style={[styles.field, index > 0 && styles.line]}>
          {child}
        </View>
      ))}
    </Card>
  );
}

/** Caching, batch and reasoning: one line until somebody needs it. */
export function OptionsRow() {
  const { batchEnabled, cacheEnabled, cacheSharePercent, reasoningMultiplier } = useLaunchState();
  const [open, setOpen] = useState(false);
  const words = [
    `Caching ${cacheEnabled ? `${Math.round(cacheSharePercent)}%` : 'off'}`,
    `Batch ${batchEnabled ? 'on' : 'off'}`,
    ...(reasoningMultiplier > 1 ? [`Reasoning ${reasoningMultiplier.toFixed(1)}×`] : []),
  ].join(' · ');
  return (
    <>
      <Card flush>
        <Row
          accessibilityHint="Opens caching, batch and reasoning settings"
          accessibilityLabel={`Options. ${words}`}
          chevron
          detail={words}
          first
          onPress={() => setOpen(true)}
          title="Options"
        />
      </Card>
      {open && <OptionsSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function OptionsSheet({ onClose }: { onClose: () => void }) {
  const ui = useUiStyles();
  const launch = useLaunchState();
  return (
    <Sheet onClose={onClose} title="Options" visible>
      <ScrollView contentContainerStyle={sheet.content} keyboardShouldPersistTaps="handled">
        <FieldCard>
          <SwitchRow
            label="Reuse repeated text (caching)"
            note={`Repeated text is billed at the lower cached price. We start by assuming ${Math.round(SUGGESTED_CACHE_SHARE * 100)}% of what you send is repeated.`}
            onChange={launch.setCacheEnabled}
            value={launch.cacheEnabled}
          />
          {launch.cacheEnabled ? (
            <NumericField
              accessibilityHint="Estimated percentage of repeated input served from the provider prompt cache"
              label="Cache hit share"
              max={100}
              onChange={launch.setCacheSharePercent}
              suffix="percent"
              value={launch.cacheSharePercent}
            />
          ) : null}
          <SwitchRow
            label="Send work in batches, where offered"
            note="Cheaper answers that arrive later. Models without a batch price stay at full price."
            onChange={launch.setBatchEnabled}
            value={launch.batchEnabled}
          />
          <NumericField
            accessibilityHint="Multiplier for hidden reasoning tokens billed at the output rate"
            label="Extra for hidden thinking"
            max={LIMITS.reasoningMultiplier[1]}
            min={LIMITS.reasoningMultiplier[0]}
            note="Leave at 1 unless your bill shows thinking tokens"
            onChange={launch.setReasoningMultiplier}
            step={0.1}
            suffix="times"
            value={launch.reasoningMultiplier}
          />
        </FieldCard>
        <Text style={ui.note}>
          Prices are before caching or batch discounts. Nothing here is counted until you turn it on.
        </Text>
      </ScrollView>
    </Sheet>
  );
}

export function SwitchRow({
  label,
  note,
  onChange,
  ...props
}: {
  accessibilityLabel?: string;
  disabled?: boolean;
  label: string;
  note?: string;
  onChange: (value: boolean) => void;
  value: boolean;
}) {
  const { isDark, theme } = useMobileTheme();
  const ui = useUiStyles();
  return (
    <View style={sheet.switchRow}>
      <View style={ui.flex}>
        <Text style={ui.rowTitle}>{label}</Text>
        {note ? <Text style={ui.note}>{note}</Text> : null}
      </View>
      <Switch
        accessibilityHint={note}
        accessibilityLabel={label}
        ios_backgroundColor={theme.border}
        onValueChange={onChange}
        thumbColor={Platform.OS === 'android' ? (isDark ? theme.text : theme.surface) : undefined}
        trackColor={{ false: theme.borderStrong, true: theme.accent }}
        {...props}
      />
    </View>
  );
}

const sheet = StyleSheet.create({
  content: { gap: 12, padding: 20, paddingTop: 4 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  headStacked: { gap: 8 },
  headSwitch: { width: 204 },
  switchRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 8 },
});

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    field: { paddingHorizontal: 16 },
    line: { borderTopColor: theme.border, borderTopWidth: 1 },
  });
}
