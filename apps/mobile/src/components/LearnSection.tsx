import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { AppText as Text } from '@/components/AppText';
import { LEARN_MODULES, type Catalog, type Model } from '@promptspend/core';

import { HelpCenter } from '@/components/HelpCenter';
import { TourTarget } from '@/components/GuidedTour';
import type { HelpDestination } from '@/lib/helpCenter';
import { useExactTokens } from '@/lib/exactTokens';
import {
  isExactCount,
  MAX_PASTE_CHARS,
  promptFieldTokens,
  type PromptInputFieldState,
} from '@/lib/promptInput';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { trackEvent } from '@/lib/usageStats';
import { LiveView } from '@/components/Live';
import { formatCount } from '@/lib/format';

const SAMPLE =
  'Compare the cost of running this prompt on several AI models at one million requests per month.';
const LATEST_REPORT_URL = 'https://promptspend.com/writing/2026-11-price-movement-report/';

export function LearnSection({
  catalog,
  initialHelpEntryId,
  onHelpEntryConsumed,
  onNavigate,
  tourScrollRef,
}: {
  catalog?: Catalog;
  initialHelpEntryId?: string;
  onHelpEntryConsumed?: () => void;
  onNavigate: (destination: HelpDestination) => void;
  tourScrollRef?: RefObject<ScrollViewInstance | null>;
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [text, setText] = useState(SAMPLE);
  const texts = useMemo(() => [text], [text]);
  // The sample is only a prompt to paste something: it does not open the token list.
  const counts = useExactTokens(texts, text !== SAMPLE);
  const field: PromptInputFieldState = { mode: 'text', text, openAiTokens: counts.get(text) ?? undefined };
  const samples = useMemo(() => (catalog ? pickSampleModels(catalog) : []), [catalog]);
  useEffect(() => {
    if (initialHelpEntryId) onHelpEntryConsumed?.();
  }, [initialHelpEntryId, onHelpEntryConsumed]);

  return (
    <View style={styles.section}>
      <HelpCenter initialEntryId={initialHelpEntryId} onNavigate={onNavigate} />

      <Pressable
        accessibilityHint="Opens the current PromptSpend market report on the website"
        accessibilityRole="link"
        onPress={() => {
          trackEvent({ name: 'link_open', link: 'market_report' });
          void WebBrowser.openBrowserAsync(LATEST_REPORT_URL);
        }}
        style={({ pressed }) => [styles.reportCard, pressed && styles.pressed]}
      >
        <Text accessibilityRole="header" style={styles.cardTitle}>
          What changed in AI prices: November 2026
        </Text>
        <Text style={styles.body}>Read what changed and why, on the website.</Text>
        <Text style={styles.reportLink}>Read the report ↗</Text>
      </Pressable>

      {catalog ? (
        <View style={styles.lab}>
          <TourTarget id="learn-token-lab" scrollRef={tourScrollRef} style={styles.labIntro}>
            <Text accessibilityRole="header" style={styles.cardTitle}>
              See how each model counts the same text
            </Text>
            <Text style={styles.body}>
              OpenAI models are counted with OpenAI’s own tokenizer. Other companies do not publish theirs, so
              those are close estimates, not exact counts.
            </Text>
          </TourTarget>
          <View style={styles.labControls}>
            <TextInput
              accessibilityHint="Counts update while you type and the text never leaves this device"
              accessibilityLabel="Sample text to tokenize"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect={false}
              importantForAutofill="no"
              maxLength={MAX_PASTE_CHARS}
              multiline
              onChangeText={setText}
              placeholder="Paste some text…"
              placeholderTextColor={theme.mutedText}
              spellCheck={false}
              style={styles.input}
              textAlignVertical="top"
              value={text}
            />
            <Text
              accessibilityLiveRegion={text.length >= MAX_PASTE_CHARS ? 'polite' : 'none'}
              style={styles.privateText}
            >
              {formatCount(text.length)} / {formatCount(MAX_PASTE_CHARS)} characters
              {text.length >= MAX_PASTE_CHARS ? ' · Limit reached. Shorten the sample to add more text.' : ''}
            </Text>
            <Text style={styles.privateText}>
              Private: this text is not saved, logged, shared, or uploaded.
            </Text>
            <LiveView quiet style={styles.tokenGrid}>
              {samples.map((model) => (
                <View key={model.id} style={styles.tokenCell}>
                  <Text style={styles.tokenCount}>
                    {isExactCount(field, model) ? '' : '≈ '}
                    {formatCount(promptFieldTokens(field, 0, model))}
                  </Text>
                  <Text style={styles.tokenModel}>{model.displayName}</Text>
                  <Text style={styles.tokenMethod}>
                    {isExactCount(field, model) ? 'exact count' : 'close estimate'}
                  </Text>
                </View>
              ))}
            </LiveView>
          </View>
        </View>
      ) : (
        <LiveView style={styles.lab}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            Counting needs the model list
          </Text>
          <Text style={styles.body}>
            The help and the lessons work without a connection. Connect and pull down to refresh to compare
            token counts.
          </Text>
        </LiveView>
      )}

      {LEARN_MODULES.map((module) => {
        const expanded = module.id === openId;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            key={module.id}
            onPress={() => setOpenId(expanded ? null : module.id)}
            style={({ pressed }) => [styles.lesson, pressed && styles.pressed]}
          >
            <View style={styles.lessonHeader}>
              <Text style={styles.number}>{module.number}</Text>
              <View style={styles.lessonHeading}>
                <Text accessibilityRole="header" style={styles.cardTitle}>
                  {module.title}
                </Text>
                <Text style={styles.meta}>
                  {module.minutes} min · {module.kind}
                </Text>
              </View>
            </View>
            <Text style={styles.body}>{module.teaser}</Text>
            {expanded && (
              <View style={styles.lessonBody}>
                {module.body.map((paragraph) => (
                  <Text key={paragraph.slice(0, 32)} style={styles.body}>
                    {paragraph}
                  </Text>
                ))}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function pickSampleModels(catalog: Catalog): Model[] {
  const preferred = ['gpt-5.4', 'claude-sonnet-5', 'deepseek-deepseek-v4-flash'];
  const chosen = catalog.getAll(preferred);
  if (chosen.length === 3) return chosen;
  const seen = new Set<string>();
  return catalog.selectableModels.filter((model) => {
    const family = model.tokenizer.kind === 'tiktoken' ? model.tokenizer.encoding : model.providerId;
    if (seen.has(family) || seen.size >= 3) return false;
    seen.add(family);
    return true;
  });
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    section: { gap: 16 },
    lab: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: 12,
      padding: 16,
    },
    labIntro: { gap: 12 },
    labControls: { gap: 12 },
    lesson: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: 12,
      padding: 16,
    },
    reportCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: 10,
      padding: 16,
    },
    reportLink: { color: theme.accent, fontSize: 14, fontWeight: '700' },
    lessonHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
    lessonHeading: { flex: 1, gap: 3 },
    number: { color: theme.accent, fontSize: 13, fontWeight: '700', letterSpacing: 1 },
    cardTitle: { color: theme.text, fontSize: 17, fontWeight: '700', lineHeight: 24 },
    body: { color: theme.mutedText, fontSize: 15, lineHeight: 22 },
    meta: { color: theme.accent, fontSize: 12, fontWeight: '700' },
    lessonBody: { borderTopColor: theme.border, borderTopWidth: 1, gap: 12, paddingTop: 12 },
    input: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      color: theme.text,
      fontSize: 15,
      lineHeight: 21,
      minHeight: 120,
      padding: 12,
    },
    privateText: { color: theme.text, fontSize: 12, fontWeight: '700', lineHeight: 16 },
    tokenGrid: { gap: 8 },
    tokenCell: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 10,
      borderWidth: 1,
      gap: 2,
      padding: 12,
    },
    tokenCount: { color: theme.text, fontSize: 22, fontVariant: ['tabular-nums'], fontWeight: '700' },
    tokenModel: { color: theme.text, fontSize: 13, fontWeight: '700' },
    tokenMethod: { color: theme.mutedText, fontSize: 12 },
    pressed: { opacity: 0.68 },
  });
}
