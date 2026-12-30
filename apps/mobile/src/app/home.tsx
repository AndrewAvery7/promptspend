import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { checkedPhrase, rankRows, type Catalog } from '@promptspend/core';

import { AppFooter } from '@/components/AppFooter';
import { AppText as Text } from '@/components/AppText';
import { FreshnessChip } from '@/components/FreshnessChip';
import { TourTarget } from '@/components/GuidedTour';
import { ContextualHelpLink } from '@/components/HelpCenter';
import Icon from '@/components/Icon';
import { LiveText } from '@/components/Live';
import { Logo } from '@/components/Logo';
import { EXAMPLES, Onboarding } from '@/components/Onboarding';
import { NoticeBar, useSaveEstimate } from '@/components/SaveEstimate';
import { SavedScenarioManager } from '@/components/SavedScenarioManager';
import { PriceGate, PriceNotice, Screen, useScreenWidth } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { ShareSheet } from '@/components/ShareSheet';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import {
  Button,
  Card,
  IconButton,
  Pill,
  Row,
  ScreenHeader,
  SectionTitle,
  useLargeText,
  useUiStyles,
} from '@/components/ui';
import { WaysToPay } from '@/components/WaysToPay';
import { formatCount, formatDate, formatMoney } from '@/lib/format';
import { introPrice } from '@/lib/modelList';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import { APP_ROUTES, helpHref, settingsHref } from '@/lib/routes';
import {
  SCENARIO_PRESETS,
  isSelectableId,
  useLaunchState,
  type SavedScenario,
  type ScenarioPreset,
} from '@/state/useLaunchState';
import { savedScenarioCost, useScenarioPricing } from '@/state/useScenarioPricing';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

const RECENT_SAVED = 5;
const FIRST_WATCHED = 6;

export default function HomeScreen() {
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const savedTop = useRef(0);
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const stacked = useLargeText();
  const launch = useLaunchState();
  const { asOf, catalog, priceOf, rows, selected, selectedModel, settling } = useScenarioPricing();
  const { margin } = useScreenWidth();
  const [sharing, setSharing] = useState(false);
  const [managed, setManaged] = useState<SavedScenario | null>(null);
  const [deleted, setDeleted] = useState<SavedScenario[]>([]);
  const [allSaved, setAllSaved] = useState(false);

  // Estimate sends people here with ?saved=all when its own save finds the list full.
  const { estimate: estimateParam, saved: savedParam } = useLocalSearchParams<{
    estimate?: string;
    saved?: string;
  }>();
  const showAllSaved = allSaved || savedParam === 'all';
  const showSavedList = () => scrollRef.current?.scrollTo?.({ animated: false, y: savedTop.current });
  useEffect(() => {
    if (savedParam === 'all') showSavedList();
  }, [savedParam]);
  // The home-screen widget opens the saved estimate it shows. One deleted since leaves people on Home.
  const { hydrated, restoreScenario, savedScenarios } = launch;
  useEffect(() => {
    if (!hydrated || !estimateParam) return;
    router.setParams({ estimate: undefined });
    const wanted = savedScenarios.find(({ id }) => id === estimateParam);
    if (!wanted) return;
    restoreScenario(wanted);
    router.navigate(APP_ROUTES.estimate);
  }, [estimateParam, hydrated, restoreScenario, router, savedScenarios]);
  const chooseWhatToRemove = () => {
    setManaged(null);
    setAllSaved(true);
    showSavedList();
  };
  const { bar, save } = useSaveEstimate(selectedModel, selected?.scaled.perMonth, chooseWhatToRemove);

  const applyExample = (preset: ScenarioPreset) => {
    launch.applyPreset(preset);
    void launch.completeOnboarding();
    router.navigate(APP_ROUTES.estimate);
  };
  const forget = (id: string) => setDeleted((items) => items.filter((item) => item.id !== id));
  const undo = deleted[0];
  const watching = selectedModel ? launch.favorites.includes(selectedModel.id) : false;
  const { conversationsPerDay, turns } = launch.workload;

  return (
    <Screen
      after={
        <>
          {undo ? (
            <NoticeBar
              action="Undo"
              dismissLabel="Dismiss delete message"
              onAction={() => {
                void launch.recoverScenario(undo).then((recovered) => {
                  if (recovered) forget(undo.id);
                });
              }}
              onDismiss={() => forget(undo.id)}
              text={`${deleted.length} deleted · ${undo.name}`}
            />
          ) : null}
          {bar}
          <SavedScenarioManager
            onChange={setManaged}
            onChooseWhatToRemove={chooseWhatToRemove}
            onDeleted={(scenario) => setDeleted((items) => [...items, scenario])}
            scenario={managed}
          />
          {catalog && selected && (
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
          )}
          <Onboarding
            onExample={applyExample}
            onImages={() => {
              void launch.completeOnboarding();
              router.navigate(APP_ROUTES.images);
            }}
            onPaste={() => {
              void launch.completeOnboarding();
              router.navigate({ params: { paste: '1' }, pathname: '/estimate' });
            }}
            onSkip={() => void launch.completeOnboarding()}
            visible={launch.hydrated && !launch.onboardingComplete}
          />
        </>
      }
      description="Your current AI cost estimate, saved estimates and the models you watch."
      header={
        <ScreenHeader
          actions={
            <>
              <SearchButton />
              <IconButton
                icon="settings-outline"
                label="Settings"
                onPress={() => router.navigate(settingsHref())}
              />
            </>
          }
          title={
            <View accessibilityLabel="PromptSpend" accessibilityRole="header" accessible>
              <Logo />
            </View>
          }
        />
      }
      refreshLabel="Refresh prices"
      scrollRef={scrollRef}
      title="PromptSpend — AI Cost Brief"
    >
      {catalog && (
        <FreshnessChip freshness={catalog.freshness()} pricesChangedOn={catalog.pricesLastChanged()} />
      )}
      <PriceGate />
      <PriceNotice />

      <TourTarget id="home-cost-brief" scrollRef={scrollRef}>
        {selectedModel && selected && (
          <Card style={styles.cost}>
            <View style={styles.costTop}>
              <View style={ui.flex}>
                <Text accessibilityRole="header" style={ui.sectionTitle}>
                  {selectedModel.displayName}
                </Text>
                <Text style={ui.note}>
                  {formatCount(conversationsPerDay)} conversations a day · {formatCount(turns)}{' '}
                  {turns === 1 ? 'turn' : 'turns'} each
                </Text>
              </View>
              <View style={styles.bookmark}>
                <IconButton
                  color={theme.accent}
                  icon={watching ? 'bookmark' : 'bookmark-outline'}
                  label={`${watching ? 'Stop watching' : 'Watch'} ${selectedModel.displayName}`}
                  onPress={() => void launch.toggleFavorite(selectedModel.id)}
                  selected={watching}
                />
              </View>
            </View>
            <View
              accessibilityLabel={`${formatMoney(selected.scaled.perMonth)} a month, ${formatMoney(selected.breakdown.total)} a conversation`}
              accessibilityRole="summary"
              accessible
            >
              <Text adjustsFontSizeToFit numberOfLines={1} style={styles.amount}>
                {formatMoney(selected.scaled.perMonth)}
              </Text>
              <Text style={ui.body}>a month · {formatMoney(selected.breakdown.total)} a conversation</Text>
            </View>
            <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
              <Button
                kind="primary"
                label="Edit estimate"
                onPress={() => router.navigate(APP_ROUTES.estimate)}
                style={stacked ? undefined : styles.main}
              />
              <Button label="Save" onPress={() => void save()} style={stacked ? undefined : styles.other} />
              <Button
                label="Share"
                onPress={() => setSharing(true)}
                style={stacked ? undefined : styles.other}
              />
            </View>
          </Card>
        )}
      </TourTarget>

      {catalog && selectedModel && selected && (
        <WaysToPay
          catalog={catalog}
          compared={rows}
          current={selected}
          model={selectedModel}
          priceOf={priceOf}
        />
      )}

      <View style={ui.section}>
        <SectionTitle title="Start from an example" />
        <ScrollView
          contentContainerStyle={[styles.pills, { paddingHorizontal: margin }]}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -margin }}
        >
          {SCENARIO_PRESETS.map((preset) => (
            <Pill
              accessibilityHint={`${EXAMPLES[preset.id]!.line}. Fills in Estimate; you can change everything.`}
              icon={EXAMPLES[preset.id]!.icon}
              key={preset.id}
              label={EXAMPLES[preset.id]!.short}
              onPress={() => applyExample(preset)}
            />
          ))}
        </ScrollView>
      </View>

      <View
        onLayout={(event) => {
          savedTop.current = event.nativeEvent.layout.y;
        }}
      >
        <SavedList
          asOf={asOf}
          catalog={catalog}
          onDeleted={(scenario) => setDeleted((items) => [...items, scenario])}
          onManage={setManaged}
          onToggleAll={() => {
            if (savedParam) router.setParams({ saved: undefined });
            setAllSaved(!showAllSaved);
          }}
          showAll={showAllSaved}
        />
      </View>
      <WatchList asOf={asOf} catalog={catalog} />

      <Card flush>
        <Row
          chevron
          detail="See what a chat you already had cost. Nothing is uploaded."
          first
          leading={<Icon color={theme.accent} name="receipt-outline" size={24} />}
          onPress={() => router.navigate(APP_ROUTES.receipt)}
          title="PromptSpend It"
        />
      </Card>
      <ContextualHelpLink
        label="How to use Home"
        onPress={() => router.navigate(helpHref('home-overview'))}
      />
      <AppFooter />
    </Screen>
  );
}

function SavedList({
  asOf,
  catalog,
  onDeleted,
  onManage,
  onToggleAll,
  showAll,
}: {
  asOf: Date;
  catalog: Catalog | null;
  onDeleted: (scenario: SavedScenario) => void;
  onManage: (scenario: SavedScenario) => void;
  onToggleAll: () => void;
  showAll: boolean;
}) {
  const router = useRouter();
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const launch = useLaunchState();
  const saved = launch.savedScenarios;
  if (!launch.hydrated || launch.persistenceBlocked) {
    return (
      <Card title="Saved">
        <LiveText style={ui.body}>
          {launch.hydrated
            ? 'Your saved estimates are protected until storage is working again. Use the options above.'
            : 'Loading saved estimates…'}
        </LiveText>
      </Card>
    );
  }
  if (saved.length === 0) {
    return (
      <Card title="Saved">
        <Text style={ui.body}>
          Tap Save on an estimate to keep it here. The text you paste is never kept.
        </Text>
      </Card>
    );
  }
  return (
    <Card
      action={
        saved.length > RECENT_SAVED ? (
          <Button
            accessibilityLabel={
              showAll ? 'Show fewer saved estimates' : `See all ${saved.length} saved estimates`
            }
            accessibilityState={{ expanded: showAll }}
            kind="plain"
            label={showAll ? 'Show fewer' : 'See all'}
            onPress={onToggleAll}
          />
        ) : undefined
      }
      flush
      title="Saved"
    >
      {saved.slice(0, showAll ? saved.length : RECENT_SAVED).map((scenario, index) => {
        const model = catalog?.get(scenario.selectedId);
        const cost = model ? savedScenarioCost(scenario, model, asOf) : null;
        const before = scenario.savedMonthly;
        const moved =
          cost !== null && before !== undefined && Math.abs(cost - before) >= Math.max(0.01, before * 0.005);
        const retired = catalog !== null && !isSelectableId(catalog, scenario.selectedId);
        const facts = [
          model?.displayName ?? scenario.selectedId,
          `${formatCount(scenario.workload.conversationsPerDay)} a day`,
          savedOn(scenario.savedAt),
        ].join(' · ');
        return (
          <SwipeToDelete
            key={scenario.id}
            label={`Delete ${scenario.name}`}
            onDelete={() => {
              void launch.deleteScenario(scenario.id).then((deleted) => deleted && onDeleted(scenario));
            }}
          >
            <View style={[styles.saved, index > 0 && ui.rowLine]}>
              <Pressable
                accessibilityHint="Opens it in Estimate. Hold to rename, copy or delete it."
                accessibilityLabel={[
                  scenario.name,
                  facts,
                  ...(retired ? ['Model retired'] : []),
                  ...(cost === null ? [] : [`${formatMoney(cost)} a month`]),
                  ...(moved ? [`was ${formatMoney(before!)} when saved`] : []),
                ].join(', ')}
                accessibilityRole="button"
                onLongPress={() => onManage(scenario)}
                onPress={() => {
                  launch.restoreScenario(scenario);
                  router.navigate(APP_ROUTES.estimate);
                }}
                style={({ pressed }) => [styles.savedMain, pressed && ui.pressed]}
              >
                <View style={ui.flex}>
                  <Text style={ui.rowTitle}>{scenario.name}</Text>
                  <Text style={ui.note}>{facts}</Text>
                  {retired && <Text style={[ui.note, { color: theme.warning }]}>Model retired</Text>}
                </View>
                {cost !== null && (
                  <View style={ui.rowValue}>
                    <Text style={ui.rowNumber}>{formatMoney(cost)}</Text>
                    <Text style={ui.unit}>{moved ? `was ${formatMoney(before!)}` : 'a month'}</Text>
                  </View>
                )}
              </Pressable>
              <IconButton
                color={theme.mutedText}
                icon="ellipsis-horizontal"
                label={`More actions for ${scenario.name}`}
                onPress={() => onManage(scenario)}
                size={20}
              />
            </View>
          </SwipeToDelete>
        );
      })}
    </Card>
  );
}

function WatchList({ asOf, catalog }: { asOf: Date; catalog: Catalog | null }) {
  const router = useRouter();
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  const launch = useLaunchState();
  const [all, setAll] = useState(false);
  const watched = launch.favorites;
  if (!launch.hydrated || launch.persistenceBlocked) {
    return (
      <Card title="Watching">
        <LiveText style={ui.body}>
          {launch.hydrated
            ? 'The models you watch are protected until storage is working again.'
            : 'Loading watched models…'}
        </LiveText>
      </Card>
    );
  }
  if (watched.length === 0) {
    return (
      <Card title="Watching">
        <Text style={ui.body}>Tap the bookmark on any model to watch its price.</Text>
        <Button label="Browse models" onPress={() => router.navigate(APP_ROUTES.data)} />
      </Card>
    );
  }
  if (!catalog) {
    return (
      <Card title="Watching">
        <Text style={ui.body}>
          {watched.length} watched {watched.length === 1 ? 'model' : 'models'} saved. Their prices show here
          once today’s prices load.
        </Text>
      </Card>
    );
  }
  return (
    <View style={ui.section}>
      <SectionTitle
        action={
          watched.length > FIRST_WATCHED ? (
            <Button
              accessibilityLabel={
                all ? 'Show fewer watched models' : `See all ${watched.length} watched models`
              }
              accessibilityState={{ expanded: all }}
              kind="plain"
              label={all ? 'Show fewer' : 'See all'}
              onPress={() => setAll((current) => !current)}
            />
          ) : undefined
        }
        note="Price changes on models you watch show up here."
        title="Watching"
      />
      <Card flush>
        {watched.slice(0, all ? watched.length : FIRST_WATCHED).map((id, index) => {
          const model = catalog.get(id);
          if (!model) {
            return (
              <Row
                detail="No longer in our price list."
                first={index === 0}
                key={id}
                title={id}
                trailing={
                  <Button
                    accessibilityLabel={`Remove from watchlist: ${id}`}
                    kind="plain"
                    label="Remove"
                    onPress={() => void launch.toggleFavorite(id)}
                  />
                }
              />
            );
          }
          const rates = modelRateDisplay(model, asOf);
          const intro = introPrice(model, asOf);
          const { provenance } = model;
          const caution = provenance.needsReview
            ? (provenance.reviewNote ?? 'Our sources disagree on this price.')
            : provenance.stale
              ? 'No longer listed by our sources.'
              : model.status === 'current'
                ? null
                : 'Older model. The company may stop selling it.';
          return (
            <Row
              accessibilityHint="Opens Estimate with this model"
              accessibilityLabel={`${model.displayName}. ${rates.accessibility}. ${checkedPhrase(provenance)}.${caution ? ` ${caution}` : ''}`}
              chevron
              detail={`${rates.input} in · ${rates.output} out`}
              first={index === 0}
              key={id}
              onPress={() => {
                launch.setSelectedId(id);
                router.navigate(APP_ROUTES.estimate);
              }}
              title={model.displayName}
            >
              {intro && <Text style={[ui.note, { color: theme.warning }]}>Promo until {intro.until}</Text>}
              {caution && <Text style={[ui.note, { color: theme.warning }]}>{caution}</Text>}
            </Row>
          );
        })}
      </Card>
    </View>
  );
}

function savedOn(savedAt: string): string {
  const date = new Date(savedAt);
  return Number.isFinite(date.getTime()) ? formatDate(date) : 'date unknown';
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    cost: { padding: 20 },
    costTop: { flexDirection: 'row', gap: 8 },
    bookmark: { marginRight: -10, marginTop: -8 },
    amount: {
      color: theme.text,
      fontSize: 44,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      letterSpacing: -1.5,
      lineHeight: 54,
    },
    buttons: { flexDirection: 'row', gap: 8 },
    buttonsStacked: { flexDirection: 'column' },
    main: { flex: 2, paddingHorizontal: 8 },
    other: { flex: 1, paddingHorizontal: 8 },
    pills: { gap: 8 },
    saved: { alignItems: 'center', flexDirection: 'row', paddingRight: 4 },
    savedMain: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 12,
      minHeight: 60,
      paddingLeft: 16,
      paddingVertical: 8,
    },
  });
}
