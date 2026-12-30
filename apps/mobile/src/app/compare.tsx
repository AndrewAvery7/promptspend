import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';

import type { Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { ComparisonHeadline, ComparisonResult, QualityNote } from '@/components/ComparisonResult';
import { FreshnessChip } from '@/components/FreshnessChip';
import { TourTarget } from '@/components/GuidedTour';
import { ModelDetails, modelForSlug } from '@/components/ModelDetails';
import { ModelNoticeCard } from '@/components/ModelNoticeCard';
import { ModelSheet } from '@/components/ModelSheet';
import { ScenarioInsights } from '@/components/ScenarioInsights';
import { PriceGate, PriceNotice, Screen, useScreenWidth } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { ShareSheet } from '@/components/ShareSheet';
import { Button, Card, IconButton, Row, ScreenHeader } from '@/components/ui';
import { formatCount } from '@/lib/format';
import { promptFieldTokens } from '@/lib/promptInput';
import { APP_ROUTES, settingsHref } from '@/lib/routes';
import { PauseLaunchState, useLaunchState } from '@/state/useLaunchState';
import { useScenarioPricing } from '@/state/useScenarioPricing';
import { useMobileTheme } from '@/theme/useMobileTheme';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * `?details=<page name>` opens one model's details, for links to the website's
 * model pages. `?swap=<id>,<id>` asks which compared model each of those replaces.
 */
export default function CompareScreen() {
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{ details?: string | string[]; swap?: string | string[] }>();
  return (
    <PauseLaunchState paused={!isFocused}>
      <Compare linkedModel={first(params.details)} swap={first(params.swap)} />
    </PauseLaunchState>
  );
}

function Compare({ linkedModel, swap }: { linkedModel?: string; swap?: string }) {
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { theme } = useMobileTheme();
  const { wide } = useScreenWidth();
  const launch = useLaunchState();
  const { asOf, catalog, priceOf, rows, selectedModel, settling } = useScenarioPricing();
  const [picking, setPicking] = useState(false);
  const [sharing, setSharing] = useState(false);
  const monthlyCost = useCallback((model: Model, on?: Date) => priceOf(model, on).scaled.perMonth, [priceOf]);
  const linked = catalog && linkedModel ? modelForSlug(catalog, linkedModel) : undefined;
  const wanted = swap ? swap.split(',').filter((id) => catalog?.get(id)) : [];
  const incoming = wanted.filter((id) => !launch.comparisonIds.includes(id));
  const swapInId = incoming[0];
  const endSwap = () => router.setParams({ swap: undefined });
  const tokenModel = rows[0]?.model ?? selectedModel;

  const workload = tokenModel && (
    <Card flush>
      <Row
        accessibilityHint="Opens Estimate, where the conversation is described"
        accessibilityLabel={`Same conversation for all: ${workloadLine(launch, tokenModel)}, ${formatCount(launch.workload.conversationsPerDay)} a day. Edit`}
        detail={workloadLine(launch, tokenModel)}
        first
        onPress={() => router.navigate(APP_ROUTES.estimate)}
        title="Same conversation for all"
        trailing={<Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>Edit</Text>}
      />
    </Card>
  );
  const more = catalog && (
    <>
      {workload}
      <QualityNote />
      <ScenarioInsights
        onLearn={() => router.navigate(APP_ROUTES.learn)}
        revenuePerUser={launch.workload.revenuePerUserPerMonth}
        rows={rows}
        workload={launch.workload}
      />
      {rows.length > 0 && (
        <Button
          icon="notifications-outline"
          label={`Get price alerts for ${rows.length === 1 ? 'this model' : 'these models'}`}
          onPress={() => {
            launch.requestAlertsFor(rows.map(({ model }) => model.id));
            router.navigate(settingsHref('alerts'));
          }}
        />
      )}
      <FreshnessChip freshness={catalog.freshness()} pricesChangedOn={catalog.pricesLastChanged()} />
    </>
  );

  return (
    <Screen
      after={
        catalog && (
          <>
            {(picking || swapInId) && (
              <ModelSheet
                asOf={asOf}
                catalog={catalog}
                keepIds={wanted}
                key={swapInId ?? 'picker'}
                kind="compare"
                monthlyCost={monthlyCost}
                onChange={launch.setComparisonIds}
                onClose={() => {
                  setPicking(false);
                  if (swap) endSwap();
                }}
                onSwapped={incoming.length > 1 ? () => {} : endSwap}
                onSetWatched={(ids, watched) => void launch.setModelsWatched(ids, watched)}
                selectedIds={launch.comparisonIds}
                swapInId={swapInId}
                watchedIds={launch.favorites}
              />
            )}
            {linked && (
              <ModelDetails
                asOf={asOf}
                catalog={catalog}
                model={linked}
                onClose={() => router.setParams({ details: undefined })}
              />
            )}
            <ShareSheet
              asOf={asOf}
              catalog={catalog}
              compared={rows}
              onClose={() => setSharing(false)}
              rows={rows}
              validateAction={() => {
                if (settling) throw new Error('Updating the comparison. Please try again in a moment.');
              }}
              visible={sharing}
            />
          </>
        )
      }
      description="Compare up to four LLMs on the same workload, on the same day's prices."
      header={
        <ScreenHeader
          actions={
            <>
              {rows.length > 0 && (
                <IconButton
                  icon="share-outline"
                  label={`Share comparison of ${rows.length} models`}
                  onPress={() => setSharing(true)}
                />
              )}
              <SearchButton />
            </>
          }
          title="Compare"
        />
      }
      scrollRef={scrollRef}
      testID="compare-scroll-view"
      side={wide && catalog ? more : undefined}
      title="Compare LLM API prices — PromptSpend"
    >
      <PriceGate />
      <PriceNotice />
      {catalog && (
        <>
          {launch.modelNotice && (
            <ModelNoticeCard notice={launch.modelNotice} onDismiss={launch.dismissModelNotice} />
          )}
          <ComparisonHeadline rows={rows} />
          <TourTarget id="compare-results" scrollRef={scrollRef}>
            <ComparisonResult catalog={catalog} onChange={() => setPicking(true)} rows={rows} />
          </TourTarget>
          {rows.length === 0 && (
            <Button icon="add" kind="primary" label="Choose models" onPress={() => setPicking(true)} />
          )}
          {!wide && more}
        </>
      )}
    </Screen>
  );
}

/** "1,200 + 280 tokens in, 700 out, 6 turns" */
function workloadLine(
  { promptInputs, workload }: Pick<ReturnType<typeof useLaunchState>, 'promptInputs' | 'workload'>,
  model: Model,
): string {
  const system = promptFieldTokens(promptInputs.system, workload.systemTokens, model);
  const user = promptFieldTokens(promptInputs.user, workload.userTokens, model);
  const output = promptFieldTokens(promptInputs.output, workload.outputTokens, model);
  const turns = workload.turns;
  return `${formatCount(system)} + ${formatCount(user)} tokens in, ${formatCount(output)} out, ${formatCount(turns)} ${turns === 1 ? 'turn' : 'turns'}`;
}
