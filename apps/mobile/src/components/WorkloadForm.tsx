import { Children, useMemo, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { LIMITS, reusesHistory, reusesPrompt, type Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { LiveText, LiveView } from '@/components/Live';
import { NumericField } from '@/components/NumericField';
import { PromptInputField } from '@/components/PromptInputField';
import { Sheet } from '@/components/Sheet';
import { Button, Card, QuietSwitch, Row, SectionTitle, useLargeText, useUiStyles } from '@/components/ui';
import { assumptionWords, type CostAssumptions } from '@/lib/costAssumptions';
import { isExactCount, promptFieldTokens, type PromptFieldKey } from '@/lib/promptInput';
import { trackEvent } from '@/lib/usageStats';
import { useLaunchState, type WorkloadState } from '@/state/useLaunchState';
import type { PricedModel } from '@/state/useScenarioPricing';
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

/** Caching, batch and the rest: one line until somebody needs it. */
export function OptionsRow({ priced }: { priced: PricedModel }) {
  const words = assumptionWords(useLaunchState());
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card flush>
        <Row
          accessibilityHint="Opens caching, batch, retries and the other settings behind this cost"
          accessibilityLabel={`Options. ${words}`}
          chevron
          detail={words}
          first
          onPress={() => setOpen(true)}
          title="Options"
        />
      </Card>
      {open && <OptionsSheet onClose={() => setOpen(false)} priced={priced} />}
    </>
  );
}

/** One conversation every five minutes, the shortest time a vendor keeps a cache. */
const STEADY_PER_DAY = 288;

const WAITS = [
  { hours: 0, label: 'Right away' },
  { hours: 2, label: 'Within 2 hours (background)' },
  { hours: 8, label: 'Within 8 hours (background)' },
  { hours: 24, label: 'Within 24 hours (batch)' },
] as const;

/** The website's caching questions and "Assuming …" settings, in its words, so both give the same bill. */
function OptionsSheet({ onClose, priced }: { onClose: () => void; priced: PricedModel }) {
  const ui = useUiStyles();
  const launch = useLaunchState();
  const { assumptions, workload } = launch;
  const { backgroundHours, cacheReuse, daysPerMonth, longCache, offPeakShare, retryRate } = assumptions;
  const change = (patch: Partial<CostAssumptions>) =>
    launch.setAssumptions((current) => ({ ...current, ...patch }));
  const typed = launch.cacheEnabled && launch.cacheSharePercent > 0;
  const wait = launch.batchEnabled ? 24 : backgroundHours;
  const { breakdown, model } = priced;
  const read = Math.round((breakdown.cachedTokens / Math.max(1, breakdown.inputTokens)) * 100);
  const byTheClock = model.pricing.rateOptions?.some((option) => option.label === 'Off-peak');
  return (
    <Sheet onClose={onClose} title="Options" visible>
      <ScrollView contentContainerStyle={sheet.content} keyboardShouldPersistTaps="handled">
        <SectionTitle title="Prompt caching" />
        <FieldCard>
          <SwitchRow
            label="Reuse the conversation so far?"
            note={
              workload.turns === 1
                ? 'One turn has no conversation to reuse yet.'
                : 'Each turn reads the earlier ones at the lower cached price.'
            }
            onChange={(history) => launch.answerCaching({ history })}
            value={reusesHistory(cacheReuse)}
          />
          <SwitchRow
            label="Is the system prompt shared across conversations?"
            note="Then it is already cached when a new one starts, if one starts every few minutes."
            onChange={(prompt) => launch.answerCaching({ prompt })}
            value={reusesPrompt(cacheReuse)}
          />
          {(cacheReuse !== 'none' || typed) && (
            <SwitchRow
              label="Keep the cache for hours, not minutes"
              note="One hour on Claude, 12 hours on GPT-5.6 and later. Saving to it costs more. Other models do not change."
              onChange={(on) => change({ longCache: on })}
              value={longCache}
            />
          )}
        </FieldCard>
        {typed && (
          <Text style={ui.note}>
            This estimate assumes {Math.round(launch.cacheSharePercent)}% of input comes from the cache.
            Answer either question to work it out instead.
          </Text>
        )}
        {cacheReuse !== 'none' && (
          <LiveText style={ui.note}>
            {read}% of input comes from the cache.
            {reusesPrompt(cacheReuse) && workload.conversationsPerDay < STEADY_PER_DAY
              ? ' With this little traffic the shared prompt often expires in between, so expect to pay more.'
              : ''}
          </LiveText>
        )}
        <SectionTitle title="How soon do you need each answer?" />
        <View accessibilityLabel="How soon do you need each answer?" accessibilityRole="radiogroup">
          <Card flush>
            {WAITS.map(({ hours, label }, index) => (
              <Row
                accessibilityLabel={label}
                accessibilityRole="radio"
                accessibilityState={{ checked: wait === hours }}
                first={index === 0}
                key={hours}
                onPress={() => {
                  launch.setBatchEnabled(hours === 24);
                  change({ backgroundHours: hours === 24 ? 0 : hours });
                }}
                title={label}
                trailing={<RadioMark on={wait === hours} />}
              />
            ))}
          </Card>
        </View>
        <Text style={ui.note}>
          Many vendors sell batch at about half price. OpenAI also sells background answers on its newest
          models. A model with no such price keeps its full rates.
        </Text>
        <SectionTitle title="What else to count" />
        <FieldCard>
          <NumericField
            accessibilityHint="Percentage of requests that fail and are sent, and billed, again"
            label="Requests sent again"
            max={100}
            note="A failed request is billed, and so is the one that replaces it."
            onChange={(value) => change({ retryRate: value / 100 })}
            suffix="percent"
            value={Math.round(retryRate * 100)}
          />
          <NumericField
            accessibilityHint="How many days of a month this runs"
            label="Days used in a month"
            max={LIMITS.daysPerMonth[1]}
            min={LIMITS.daysPerMonth[0]}
            onChange={(days) => change({ daysPerMonth: days })}
            suffix="days"
            value={daysPerMonth}
          />
          {byTheClock || offPeakShare > 0 ? (
            <NumericField
              accessibilityHint="Percentage of the work done in the vendor's cheaper hours"
              label="Work done off-peak"
              max={100}
              note="DeepSeek halves its prices outside 01:00–04:00 and 06:00–10:00 UTC on weekdays. Traffic spread evenly through the week is about 79% off-peak."
              onChange={(value) => change({ offPeakShare: value / 100 })}
              suffix="percent"
              value={Math.round(offPeakShare * 100)}
            />
          ) : null}
          <NumericField
            accessibilityHint="Multiplier for hidden reasoning tokens billed at the output rate"
            label="Reasoning-token multiplier"
            max={LIMITS.reasoningMultiplier[1]}
            min={LIMITS.reasoningMultiplier[0]}
            note="Thinking models bill hidden reasoning as output. Raise this to model that."
            onChange={launch.setReasoningMultiplier}
            step={0.1}
            suffix="times"
            value={launch.reasoningMultiplier}
          />
        </FieldCard>
        <Text style={ui.note}>
          Prices are before caching or batch discounts until you turn them on here. Long-prompt prices need no
          setting: they apply to any request over the limit.
        </Text>
      </ScrollView>
    </Sheet>
  );
}

function RadioMark({ on }: { on: boolean }) {
  const { theme } = useMobileTheme();
  return (
    <Icon
      color={on ? theme.accent : theme.mutedText}
      name={on ? 'radio-button-on' : 'radio-button-off'}
      size={22}
    />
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
