import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { rankRows, type Model } from '@promptspend/core';

import { AppFooter } from '@/components/AppFooter';
import { AppText as Text } from '@/components/AppText';
import { CostBar } from '@/components/CostBars';
import { QualityNote } from '@/components/ComparisonResult';
import { CostWarnings, EstimateDetails, EstimateResult } from '@/components/EstimateResult';
import { FreshnessChip } from '@/components/FreshnessChip';
import { TourTarget } from '@/components/GuidedTour';
import { ContextualHelpLink } from '@/components/HelpCenter';
import Icon from '@/components/Icon';
import { useAnnounceTotal } from '@/components/Live';
import { ModelNoticeCard } from '@/components/ModelNoticeCard';
import { ModelSheet } from '@/components/ModelSheet';
import { useSaveEstimate } from '@/components/SaveEstimate';
import { SavingsPlaybook } from '@/components/SavingsPlaybook';
import { ScenarioInsights } from '@/components/ScenarioInsights';
import { PriceGate, PriceNotice, Screen, useScreenWidth } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { SectionSwitcher } from '@/components/SectionSwitcher';
import { SensitivityLab } from '@/components/SensitivityLab';
import { ShareSheet } from '@/components/ShareSheet';
import { Button, Card, IconButton, Row, ScreenHeader, SectionTitle, useUiStyles } from '@/components/ui';
import { ConversationCard, OptionsRow, TrafficCard } from '@/components/WorkloadForm';
import { formatMoney } from '@/lib/format';
import { assertNumericDraftsValid } from '@/lib/numericDrafts';
import { ratesLine } from '@/lib/pricingDisplay';
import { APP_ROUTES, helpHref, savedScenariosHref, settingsHref } from '@/lib/routes';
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
import { useScenarioPricing, type PricedModel } from '@/state/useScenarioPricing';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

/** `?paste=1` opens it ready for pasted text, from the first-run screen. */
export default function EstimateScreen() {
  const params = useLocalSearchParams() as SharedScenarioParams & { paste?: string };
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
      <Estimate startPasting={params.paste === '1'} />
    </PauseLaunchState>
  );
}

function Estimate({ startPasting }: { startPasting: boolean }) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { theme } = useMobileTheme();
  const { wide } = useScreenWidth();
  const launch = useLaunchState();
  const { asOf, catalog, priceOf, rows, scenario, selected, selectedModel, settling } = useScenarioPricing();
  const [picking, setPicking] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [details, setDetails] = useState(false);
  const { bar, save } = useSaveEstimate(selectedModel, selected?.scaled.perMonth, () =>
    router.navigate(savedScenariosHref()),
  );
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

  const header = (
    <ScreenHeader
      actions={
        <>
          {selected && (
            <>
              <IconButton
                color={theme.accent}
                icon="share-outline"
                label="Share this estimate"
                onPress={() => setSharing(true)}
              />
              <IconButton
                color={theme.accent}
                icon="bookmark-outline"
                label="Save this estimate"
                onPress={() => void save()}
              />
            </>
          )}
          <SearchButton />
        </>
      }
      center={
        wide ? (
          <View style={styles.switch}>
            <SectionSwitcher current="text" />
          </View>
        ) : undefined
      }
      title="Estimate"
    />
  );
  const playbook = selectedModel && (
    <SavingsPlaybook
      asOf={asOf}
      comparisonRows={rows}
      model={selectedModel}
      onApply={applyLever}
      promptInputs={launch.promptInputs}
      scenario={scenario}
      startOpen={wide}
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
                  kind="single"
                  monthlyCost={monthlyCost}
                  onChange={([id]) => id && launch.setSelectedId(id)}
                  onClose={() => setPicking(false)}
                  selectedIds={[selectedModel.id]}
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
      lead={wide ? null : <SectionSwitcher current="text" />}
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
            <OtherModels rows={rows} selectedId={selectedModel.id} />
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
              onChoose={() => setPicking(true)}
              onDismiss={launch.dismissModelNotice}
            />
          )}
          <Card flush>
            <Row
              accessibilityHint="Opens the list of models"
              accessibilityLabel={`Model: ${selectedModel.displayName}. Change`}
              chevron
              first
              onPress={() => setPicking(true)}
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
          {playbook}
          <SensitivityLab
            asOf={asOf}
            key={`what-if-${selectedModel.id}`}
            model={selectedModel}
            onApply={applyPreview}
            promptInputs={launch.promptInputs}
            scenario={scenario}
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
          <ContextualHelpLink
            label="How to use Estimate"
            onPress={() => router.navigate(helpHref('estimate-overview'))}
          />
        </>
      )}
      <AppFooter />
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

/** The compared models beside the estimate, on a wide screen. */
function OtherModels({
  rows,
  selectedId,
}: {
  rows: ReturnType<typeof useScenarioPricing>['rows'];
  selectedId: string;
}) {
  const router = useRouter();
  const ui = useUiStyles();
  const others = rows.filter((row) => row.model.id !== selectedId);
  if (others.length === 0) return null;
  const most = Math.max(...rows.map((row) => row.scaled.perMonth));
  return (
    <View style={ui.section}>
      <SectionTitle
        action={<Button kind="plain" label="Compare" onPress={() => router.navigate(APP_ROUTES.compare)} />}
        title="Same work on other models"
      />
      <Card>
        {others.map((row) => (
          <View key={row.model.id} style={styles.other}>
            <View
              accessibilityLabel={`${row.model.displayName}, ${formatMoney(row.scaled.perMonth)} a month`}
              accessible
              style={styles.otherLine}
            >
              <Text style={[ui.rowTitle, ui.flex]}>{row.model.displayName}</Text>
              <Text style={ui.rowNumber}>{formatMoney(row.scaled.perMonth)}</Text>
            </View>
            <CostBar best={row.isCheapest} length={most > 0 ? row.scaled.perMonth / most : 0} />
          </View>
        ))}
      </Card>
      <QualityNote />
    </View>
  );
}

const styles = StyleSheet.create({
  switch: { width: 320 },
  pair: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  other: { gap: 6 },
  otherLine: { alignItems: 'center', flexDirection: 'row', gap: 12 },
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
