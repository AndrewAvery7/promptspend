import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AboveKeyboard } from '@/components/AboveKeyboard';
import { AppText as Text, TYPE_ROLES } from '@/components/AppText';
import { VideoEstimator, VideoModelDetail, VideoModelList } from '@/components/VideoSection';
import { NumericDraftScopeProvider } from '@/components/NumericDraftScope';
import { useScreenWidth } from '@/components/Screen';
import { SectionSwitcher } from '@/components/SectionSwitcher';
import { ScreenHeader } from '@/components/ui';
import { WebDocumentHead } from '@/components/WebDocumentHead';
import {
  loadMobileVideoCatalog,
  readSavedVideoCatalog,
  type MobileVideoCatalogResult,
} from '@/data/videoCatalog';
import { videoModelHref, pricesSectionHref, APP_ROUTES } from '@/lib/routes';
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
  const isFocused = useIsFocused();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { from: fromParam, model: modelParam } = useLocalSearchParams<{
    from?: string;
    model?: string | string[];
  }>();
  const modelId = Array.isArray(modelParam) ? modelParam[0] : modelParam;
  // Opened from Prices it leads with the prices, and Text goes back there.
  const from = fromParam === 'prices' ? 'prices' : 'estimate';
  const { margin } = useScreenWidth();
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
  const model = catalog && modelId ? catalog.models.find((m) => m.id === modelId) : undefined;

  useEffect(() => {
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [modelId]);

  const list = (current: MobileVideoCatalogResult['catalog']) => (
    <VideoModelList catalog={current} onOpenModel={(id) => router.navigate(videoModelHref(id, from))} />
  );

  return (
    <NumericDraftScopeProvider active={isFocused}>
      <WebDocumentHead
        description="Video-generation API prices per second from every vendor's own page, with an estimator."
        title={model ? `${model.displayName} video prices — PromptSpend` : 'AI video prices — PromptSpend'}
      />
      <SafeAreaView edges={['top', 'right', 'left']} role="main" style={styles.safeArea}>
        <AboveKeyboard>
          <View style={[styles.column, { paddingHorizontal: margin }]}>
            <ScreenHeader title={from === 'prices' ? 'Prices' : 'Estimate'} />
          </View>
          <ScrollView
            contentContainerStyle={[styles.column, styles.content, { paddingHorizontal: margin }]}
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            ref={scrollRef}
            refreshControl={
              <RefreshControl
                accessibilityLabel="Refresh video prices"
                colors={[theme.accent]}
                onRefresh={() => void refresh()}
                refreshing={refreshing}
                tintColor={theme.accent}
              />
            }
            testID="video-scroll-view"
          >
            <SectionSwitcher current="video" from={from} />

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
                onBack={() =>
                  router.navigate(from === 'prices' ? pricesSectionHref('video') : APP_ROUTES.video)
                }
              />
            ) : (
              <>
                {modelId ? (
                  <Text style={styles.warning}>
                    That video model is not listed. Showing every model instead.
                  </Text>
                ) : null}
                {from === 'prices' ? (
                  <>
                    {list(catalog)}
                    <VideoEstimator catalog={catalog} />
                  </>
                ) : (
                  <>
                    <VideoEstimator catalog={catalog} />
                    {list(catalog)}
                  </>
                )}
              </>
            )}
          </ScrollView>
        </AboveKeyboard>
      </SafeAreaView>
    </NumericDraftScopeProvider>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    safeArea: { backgroundColor: theme.background, flex: 1 },
    column: { alignSelf: 'center', maxWidth: 784, width: '100%' },
    content: { gap: 16, paddingBottom: 32 },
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
