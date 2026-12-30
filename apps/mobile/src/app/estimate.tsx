import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { rankRows, type Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { ComparisonResult, QualityNote } from '@/components/ComparisonResult';
import { CostWarnings, EstimateDetails, EstimateResult } from '@/components/EstimateResult';
import { FreshnessChip } from '@/components/FreshnessChip';
import { TourTarget } from '@/components/GuidedTour';
import Icon from '@/components/Icon';
import { useAnnounceTotal } from '@/components/Live';
import { ModelNoticeCard } from '@/components/ModelNoticeCard';
import { ModelSheet } from '@/components/ModelSheet';
import { useSaveEstimate } from '@/components/SaveEstimate';
import { SavingsPlaybook } from '@/components/SavingsPlaybook';
import { ScenarioInsights } from '@/components/ScenarioInsights';
import { PriceGate, PriceNotice, Screen, useScreenWidth } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { sectionSwitch } from '@/components/SectionSwitcher';
import { SensitivityLab } from '@/components/SensitivityLab';
import { ShareSheet } from '@/components/ShareSheet';
import { Button, Card, IconButton, Row, ScreenHeader, SectionTitle, useUiStyles } from '@/components/ui';
import { ConversationCard, OptionsRow, TrafficCard } from '@/components/WorkloadForm';
import { formatMoney } from '@/lib/format';
import { assertNumericDraftsValid } from '@/lib/numericDrafts';
import { ratesLine } from '@/lib/pricingDisplay';
import { APP_ROUTES, savedScenariosHref, settingsHref } from '@/lib/routes';
import type { SavingsLever } from '@/lib/savingsPlaybook';
import type { SensitivityDraft } from '@/lib/sensitivity';
import {
  isAgentLink,
  readSharedScenario,
  websiteEstimateUrl,
  type SharedScenarioParams,
} from '@/lib/sharedScenarioLink';
import { trackEvent } from '@/lib/usageStats';
import { PauseLaunchState, useLaunchState } from '@/state/useLaunchState';
import { useSavings, useScenarioPricing, type PricedModel } from '@/state/useScenarioPricing';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

/** `?paste=1` opens it ready for pasted text, from the first-run screen; `?ways=1` at the ways to save. */
export default function EstimateScreen() {
  const params = useLocalSearchParams() as SharedScenarioParams & { paste?: string; ways?: string };
  const isFocused = useIsFocused();
  const launch = useLaunchState();
  const handledLink = useRef<string | null>(null);
  const shared = useMemo(() => readSharedScenario(params), [params]);

  useEffect(() => {
    if (!launch.hydrated || !shared || handledLink.current === shared.signature) return;
    handledLink.current = shared.signature;
    if (isAgentLink(shared.scenario)) {
      Alert.alert(
        'Open this one on the website?',
        'This link prices an AI agent run, step by step. The app cannot do that yet, so it would show a different cost.',
        [
          { text: 'Not now', style: 'cancel' },
          {
            text: 'Open website',
            onPress: () =>
              void WebBrowser.openBrowserAsync(websiteEstimateUrl(shared.signature)).catch(() =>
                Alert.alert('The website could not open', 'Check your connection and try again.'),
              ),
          },
        ],
      );
      return;
    }
    Alert.alert(
      'Open shared estimate?',
      'This link holds model choices, token counts and settings. It never holds the text someone pasted.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open estimate', onPress: () => launch.applySharedScenario(shared.scenario) },
      ],
    );
  }, [launch, shared]);

  // Every tab but the one in front keeps its last numbers until it is opened.
  return (
    <PauseLaunchState paused={!isFocused}>
      <Estimate showWays={params.ways === '1'} startPasting={params.paste === '1'} />
    </PauseLaunchState>
  );
}

function Estimate({ showWays, startPasting }: { showWays: boolean; startPasting: boolean }) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const ui = useUiStyles();
  const { wide } = useScreenWidth();
  const launch = useLaunchState();
  const pricing = useScenarioPricing();
  const { asOf, catalog, priceOf, rows, selected, selectedModel, settled, settling } = pricing;
  const levers = useSavings(pricing);
  const [picking, setPicking] = useState<'compare' | 'single' | null>(null);
  const [waysOpen, setWaysOpen] = useState(false);
  const waysTop = useRef(0);
  const sawWays = useRef(false);
  useEffect(() => {
    if (!showWays) sawWays.current = false;
    if (!showWays || sawWays.current) return;
    sawWays.current = true;
    setWaysOpen(true);
    scrollRef.current?.scrollTo?.({ animated: false, y: waysTop.current });
    router.setParams({ ways: undefined });
  }, [router, showWays]);
  const [sharing, setSharing] = useState(false);
  const [details, setDetails] = useState(false);
  const { bar, save } = useSaveEstimate(selectedModel, () => router.navigate(savedScenariosHref()));
  const monthlyCost = useCallback((model: Model, on?: Date) => priceOf(model, on).scaled.perMonth, [priceOf]);
  useAnnounceTotal(
    selectedModel && selected
      ? `${selectedModel.displayName}, ${formatMoney(selected.scaled.perMonth)} per month`
      : null,
    isFocused,
  );

  const ready = (title: string): boolean => {
    try {
      assertNumericDraftsValid();
      launch.assertCurrentPricing();
      return true;
    } catch (error) {
      Alert.alert(title, error instanceof Error ? error.message : 'Finish the numbers first.');
      return false;
    }
  };
  const applyLever = (lever: SavingsLever) => {
    if (!ready('Check this estimate')) return;
    const { kind, proposedModelId, proposedValue } = lever;
    if (kind === 'model' && proposedModelId) launch.setSelectedId(proposedModelId);
    if (kind === 'output' && proposedValue !== undefined)
      launch.setWorkload((current) => ({ ...current, outputTokens: proposedValue }));
    if (kind === 'turns' && proposedValue !== undefined)
      launch.setWorkload((current) => ({ ...current, turns: proposedValue }));
    if (kind === 'cache') launch.answerCaching({ history: true });
    if (kind === 'batch') launch.setBatchEnabled(true);
    trackEvent({ name: 'savings_applied', idea: kind });
  };
  const applyPreview = (draft: SensitivityDraft) => {
    if (!ready('Check these numbers')) return;
    launch.setWorkload((current) => ({
      ...current,
      conversationsPerDay: draft.conversationsPerDay,
      outputTokens: launch.promptInputs.output.mode === 'tokens' ? draft.outputTokens : current.outputTokens,
      turns: draft.turns,
    }));
  };

  const sections = sectionSwitch(wide, 'text', 'estimate');
  const header = (
    <ScreenHeader
      actions={
        <>
          {selected && (
            <>
              <IconButton icon="share-outline" label="Share this estimate" onPress={() => setSharing(true)} />
              <IconButton icon="bookmark-outline" label="Save this estimate" onPress={() => void save()} />
            </>
          )}
          <SearchButton />
        </>
      }
      center={sections.center}
      title="Estimate"
    />
  );
  return (
    <Screen
      after={
        <>
          {bar}
          {catalog && selectedModel && selected && (
            <>
              {picking && (
                <ModelSheet
                  asOf={asOf}
                  catalog={catalog}
                  kind={picking}
                  monthlyCost={monthlyCost}
                  onClose={() => setPicking(null)}
                  {...(picking === 'single'
                    ? {
                        onChange: ([id]: string[]) => id && launch.setSelectedId(id),
                        selectedIds: [selectedModel.id],
                      }
                    : { onChange: launch.setComparisonIds, selectedIds: launch.comparisonIds })}
                />
              )}
              {details && (
                <EstimateDetails
                  breakdown={selected.breakdown}
                  country={catalog.provider(selectedModel)?.country}
                  model={selectedModel}
                  onClose={() => setDetails(false)}
                  scaled={selected.scaled}
                />
              )}
              <ShareSheet
                asOf={asOf}
                catalog={catalog}
                compared={rows}
                onClose={() => setSharing(false)}
                rows={rankRows([selected])}
                validateAction={() => {
                  if (settling) throw new Error('Updating the cost. Please try again in a moment.');
                }}
                visible={sharing}
              />
            </>
          )}
        </>
      }
      description="Estimate one LLM API workload with current prices and settings you can see."
      header={header}
      lead={sections.lead}
      pinned={
        selectedModel && selected && !wide ? (
          <TotalCard model={selectedModel} onPress={() => setDetails(true)} priced={selected} />
        ) : undefined
      }
      scrollRef={scrollRef}
      side={
        wide && catalog && selectedModel && selected ? (
          <>
            <EstimateResult
              breakdown={selected.breakdown}
              country={catalog.provider(selectedModel)?.country}
              model={selectedModel}
              scaled={selected.scaled}
            />
            <View style={styles.pair}>
              <Button kind="primary" label="Save" onPress={() => void save()} style={styles.half} />
              <Button label="Share" onPress={() => setSharing(true)} style={styles.half} />
            </View>
            {rows.length > 0 && (
              <View style={ui.section}>
                <SectionTitle title="Same work on other models" />
                <ComparisonResult catalog={catalog} onChange={() => setPicking('compare')} rows={rows} />
                <QualityNote />
              </View>
            )}
          </>
        ) : undefined
      }
      testID="estimate-scroll-view"
      title="Estimate LLM API cost — PromptSpend"
    >
      <PriceGate />
      <PriceNotice />
      {catalog && selectedModel && selected && (
        <>
          <CostWarnings breakdown={selected.breakdown} />
          {launch.modelNotice && (
            <ModelNoticeCard
              notice={launch.modelNotice}
              onChoose={() => setPicking('single')}
              onDismiss={launch.dismissModelNotice}
            />
          )}
          <Card flush>
            <Row
              accessibilityHint="Opens the list of models"
              accessibilityLabel={`Model: ${selectedModel.displayName}. Change`}
              chevron
              first
              onPress={() => setPicking('single')}
              title="Model"
              value={selectedModel.displayName}
              valueIsName
              valueNote={`${ratesLine(selectedModel, asOf)} per million`}
            />
          </Card>
          <TourTarget id="estimate-workload" scrollRef={scrollRef}>
            <ConversationCard model={selectedModel} startPasting={startPasting} />
          </TourTarget>
          <TrafficCard />
          <OptionsRow priced={selected} />
          <View
            onLayout={(event) => {
              waysTop.current = event.nativeEvent.layout.y;
            }}
          >
            <SavingsPlaybook
              levers={levers}
              onApply={applyLever}
              onToggle={wide ? undefined : () => setWaysOpen((open) => !open)}
              open={waysOpen}
              outputPasted={launch.promptInputs.output.mode === 'text'}
            />
          </View>
          <SensitivityLab
            asOf={asOf}
            key={`what-if-${selectedModel.id}`}
            model={selectedModel}
            onApply={applyPreview}
            promptInputs={launch.promptInputs}
            scenario={settled.scenario}
          />
          <ScenarioInsights
            onLearn={() => router.navigate(APP_ROUTES.learn)}
            revenuePerUser={launch.workload.revenuePerUserPerMonth}
            rows={rankRows([selected])}
            workload={launch.workload}
          />
          <Button
            icon="notifications-outline"
            label="Get price alerts for this model"
            onPress={() => {
              launch.requestAlertsFor([selectedModel.id]);
              router.navigate(settingsHref('alerts'));
            }}
          />
          <FreshnessChip freshness={catalog.freshness()} pricesChangedOn={catalog.pricesLastChanged()} />
        </>
      )}
    </Screen>
  );
}

/** The figure people came for, in view while they type. Tapping it shows what is behind it. */
function TotalCard({ model, onPress, priced }: { model: Model; onPress: () => void; priced: PricedModel }) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const total = useMemo(() => createTotalStyles(theme), [theme]);
  const { breakdown, scaled } = priced;
  return (
    <Pressable
      accessibilityHint="Shows the cost a day, a year and a user, and the math"
      accessibilityLabel={`Live estimate. ${model.displayName}, ${formatMoney(scaled.perMonth)} per month, ${formatMoney(breakdown.total)} per conversation.`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [total.card, pressed && ui.rowPressed]}
    >
      <View style={ui.flex}>
        <Text numberOfLines={2} style={ui.rowTitle}>
          {model.displayName}
        </Text>
        <Text style={ui.note}>{formatMoney(breakdown.total)} a conversation</Text>
      </View>
      <View style={ui.rowValue}>
        <Text style={total.amount}>{formatMoney(scaled.perMonth)}</Text>
        <Text style={ui.note}>a month</Text>
      </View>
      <Icon color={theme.mutedText} name="chevron-down" size={18} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
});

function createTotalStyles(theme: MobileTheme) {
  return StyleSheet.create({
    card: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderColor: theme.borderStrong,
      borderRadius: 16,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 12,
      minHeight: 72,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    amount: {
      color: theme.text,
      fontSize: 28,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      letterSpacing: -0.8,
      lineHeight: 34,
    },
  });
}
