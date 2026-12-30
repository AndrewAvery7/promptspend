import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, type ScrollViewInstance } from 'react-native';

import { AppText as Text, TYPE_ROLES } from '@/components/AppText';
import { VideoEstimator, VideoModelDetail, VideoModelList } from '@/components/VideoSection';
import { Screen, useScreenWidth } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { sectionSwitch } from '@/components/SectionSwitcher';
import { ScreenHeader } from '@/components/ui';
import {
  loadMobileVideoCatalog,
  readSavedVideoCatalog,
  type MobileVideoCatalogResult,
} from '@/data/videoCatalog';
import { videoModelHref, pricesSectionHref, APP_ROUTES } from '@/lib/routes';
import { useOldPricesDay } from '@/state/oldPrices';
import type { MobileTheme } from '@/theme/tokens';
import { PRICE_RECHECK_MS, useOnReturn } from '@/lib/useOnReturn';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { LiveText, LiveView } from '@/components/Live';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

/**
 * The Video section: video-generation prices per second, kept apart from
 * every text and image screen. It loads its own catalog
 * (`data/videoCatalog.ts`); `?model=<id>` opens one model's page.
 */
export default function VideoScreen() {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { from: fromParam, model: modelParam } = useLocalSearchParams<{
    from?: string;
    model?: string | string[];
  }>();
  const modelId = Array.isArray(modelParam) ? modelParam[0] : modelParam;
  // Opened from Prices it leads with the prices, and Text goes back there.
  const from = fromParam === 'prices' ? 'prices' : 'estimate';
  const { wide } = useScreenWidth();
  const [result, setResult] = useState<MobileVideoCatalogResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  /** Loads the catalog; `isCurrent` stops a late answer from an unmounted screen landing. */
  const load = useCallback(
    (isCurrent: () => boolean = () => true) =>
      loadMobileVideoCatalog().then(
        (next) => {
          if (!isCurrent()) return;
          setResult(next);
          setError(null);
        },
        (cause: unknown) => {
          if (!isCurrent()) return;
          setError(cause instanceof Error ? cause.message : 'Video prices are unavailable.');
        },
      ),
    [],
  );

  useEffect(() => {
    let alive = true;
    // The saved prices first, unless the download has already answered.
    void readSavedVideoCatalog().then((saved) => {
      if (alive && saved) setResult((current) => current ?? saved);
    });
    void load(() => alive);
    return () => {
      alive = false;
    };
  }, [load]);

  useOnReturn(() => {
    if (!result || Date.now() - result.refreshedAt.getTime() > PRICE_RECHECK_MS) void load();
  });

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const catalog = result?.catalog ?? null;
  const oldPricesDay = useOldPricesDay(result?.refreshedAt);
  const model = catalog && modelId ? catalog.models.find((m) => m.id === modelId) : undefined;

  useEffect(() => {
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [modelId]);

  const list = (current: MobileVideoCatalogResult['catalog']) => (
    <VideoModelList catalog={current} onOpenModel={(id) => router.navigate(videoModelHref(id, from))} />
  );

  const estimator = catalog && <VideoEstimator catalog={catalog} />;
  const prices = catalog && list(catalog);
  const [main, second] = from === 'prices' ? [prices, estimator] : [estimator, prices];
  const sections = sectionSwitch(wide, 'video', from);

  return (
    <Screen
      description="Video-generation API prices per second from every vendor's own page, with an estimator."
      header={
        <ScreenHeader
          actions={<SearchButton />}
          center={sections.center}
          title={from === 'prices' ? 'Prices' : 'Estimate'}
        />
      }
      lead={sections.lead}
      oldPricesDay={oldPricesDay}
      onRefresh={() => void refresh()}
      refreshLabel="Refresh video prices"
      refreshing={refreshing}
      scrollRef={scrollRef}
      side={wide && !model ? second : undefined}
      testID="video-scroll-view"
      title={model ? `${model.displayName} video prices — PromptSpend` : 'AI video prices — PromptSpend'}
    >
      {result?.warning ? <LiveText style={styles.warning}>{result.warning}</LiveText> : null}

      {!catalog ? (
        <LiveView style={styles.gateCard}>
          <Text accessibilityRole="header" style={styles.gateTitle}>
            {error ? 'We can’t get current video prices.' : 'Checking today’s video prices…'}
          </Text>
          {error ? <Text style={styles.gateText}>{error} Pull down to try again.</Text> : null}
        </LiveView>
      ) : model ? (
        <VideoModelDetail
          catalog={catalog}
          model={model}
          onBack={() => router.navigate(from === 'prices' ? pricesSectionHref('video') : APP_ROUTES.video)}
        />
      ) : (
        <>
          {modelId ? (
            <Text style={styles.warning}>That video model is not listed. Showing every model instead.</Text>
          ) : null}
          {main}
          {!wide && second}
        </>
      )}
    </Screen>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    warning: { color: theme.warning, ...TYPE_ROLES.caption, fontWeight: '600' },
    gateCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: 8,
      padding: 16,
    },
    gateTitle: { color: theme.text, fontSize: 17, fontWeight: '800' },
    gateText: { color: theme.mutedText, ...TYPE_ROLES.label },
  });
}
