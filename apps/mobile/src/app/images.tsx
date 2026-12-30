import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, type ScrollViewInstance } from 'react-native';

import { AppText as Text, TYPE_ROLES } from '@/components/AppText';
import { ImageEstimator, ImageModelDetail, ImageModelList } from '@/components/ImagesSection';
import { Screen, useScreenWidth } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { sectionSwitch } from '@/components/SectionSwitcher';
import { ScreenHeader } from '@/components/ui';
import {
  loadMobileImageCatalog,
  readSavedImageCatalog,
  type MobileImageCatalogResult,
} from '@/data/imageCatalog';
import { imageModelHref, pricesSectionHref, APP_ROUTES } from '@/lib/routes';
import { useOldPricesDay } from '@/state/oldPrices';
import type { MobileTheme } from '@/theme/tokens';
import { PRICE_RECHECK_MS, useOnReturn } from '@/lib/useOnReturn';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { LiveText, LiveView } from '@/components/Live';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

/**
 * The Images section: image-generation prices, kept apart from every text
 * screen. It loads its own catalog (`data/imageCatalog.ts`); `?model=<id>`
 * opens one model's page.
 */
export default function ImagesScreen() {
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
  const [result, setResult] = useState<MobileImageCatalogResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  /** Loads the catalog; `isCurrent` stops a late answer from an unmounted screen landing. */
  const load = useCallback(
    (isCurrent: () => boolean = () => true) =>
      loadMobileImageCatalog().then(
        (next) => {
          if (!isCurrent()) return;
          setResult(next);
          setError(null);
        },
        (cause: unknown) => {
          if (!isCurrent()) return;
          setError(cause instanceof Error ? cause.message : 'Image prices are unavailable.');
        },
      ),
    [],
  );

  useEffect(() => {
    let alive = true;
    // The saved prices first, unless the download has already answered.
    void readSavedImageCatalog().then((saved) => {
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

  const list = (current: MobileImageCatalogResult['catalog']) => (
    <ImageModelList catalog={current} onOpenModel={(id) => router.navigate(imageModelHref(id, from))} />
  );

  const estimator = catalog && <ImageEstimator catalog={catalog} />;
  const prices = catalog && list(catalog);
  const [main, second] = from === 'prices' ? [prices, estimator] : [estimator, prices];
  const sections = sectionSwitch(wide, 'images', from);

  return (
    <Screen
      description="Image-generation API prices from every vendor's own page, with an estimator."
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
      refreshLabel="Refresh image prices"
      refreshing={refreshing}
      scrollRef={scrollRef}
      side={wide && !model ? second : undefined}
      testID="images-scroll-view"
      title={model ? `${model.displayName} image prices — PromptSpend` : 'AI image prices — PromptSpend'}
    >
      {result?.warning ? <LiveText style={styles.warning}>{result.warning}</LiveText> : null}

      {!catalog ? (
        <LiveView style={styles.gateCard}>
          <Text accessibilityRole="header" style={styles.gateTitle}>
            {error ? 'We can’t get current image prices.' : 'Checking today’s image prices…'}
          </Text>
          {error ? <Text style={styles.gateText}>{error} Pull down to try again.</Text> : null}
        </LiveView>
      ) : model ? (
        <ImageModelDetail
          catalog={catalog}
          model={model}
          onBack={() => router.navigate(from === 'prices' ? pricesSectionHref('images') : APP_ROUTES.images)}
        />
      ) : (
        <>
          {modelId ? (
            <Text style={styles.warning}>That image model is not listed. Showing every model instead.</Text>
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
