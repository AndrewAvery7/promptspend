import { useIsFocused } from 'expo-router';
import { useMemo, type PropsWithChildren, type ReactNode, type RefObject } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AboveKeyboard } from '@/components/AboveKeyboard';
import { AppText as Text } from '@/components/AppText';
import { LiveView } from '@/components/Live';
import { NumericDraftScopeProvider } from '@/components/NumericDraftScope';
import { OldPricesBar } from '@/components/OldPrices';
import { PersistenceStatus } from '@/components/PersistenceStatus';
import { Button, Card, useUiStyles } from '@/components/ui';
import { WebDocumentHead } from '@/components/WebDocumentHead';
import { formatDateTime } from '@/lib/format';
import { useLaunchState } from '@/state/useLaunchState';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export const WIDE_FROM = 900;
const TABLET_FROM = 768;

/** `wide` has room for two columns; `margin` is the space at each edge. */
export function useScreenWidth(): { margin: number; wide: boolean } {
  const { fontScale, width } = useWindowDimensions();
  return { margin: width >= TABLET_FROM ? 32 : 16, wide: width >= WIDE_FROM && fontScale < 1.4 };
}

interface ScreenProps {
  /** Sheets and bars drawn over the page. */
  after?: ReactNode;
  description: string;
  header: ReactNode;
  /** Stays in view while the rest scrolls. */
  pinned?: ReactNode;
  /** Scrolls away, above `pinned`. */
  lead?: ReactNode;
  /** For a page with prices of its own: the day they were checked, if that is over a day ago. */
  oldPricesDay?: string | null;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshLabel?: string;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /** A second column that stays put, on a screen wide enough for one. */
  side?: ReactNode;
  testID?: string;
  title: string;
}

/**
 * The frame every tab shares: title row, page, pull to refresh, and the same
 * margins. A page uses the whole width at every size, so nothing moves sideways
 * from one tab to the next.
 */
export function Screen({
  after,
  children,
  description,
  header,
  lead,
  oldPricesDay,
  onRefresh,
  pinned,
  refreshing,
  refreshLabel = 'Refresh pricing catalog',
  scrollRef,
  side,
  testID,
  title,
}: PropsWithChildren<ScreenProps>) {
  const isFocused = useIsFocused();
  const launch = useLaunchState();
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { margin } = useScreenWidth();
  const refresh = onRefresh ?? (() => void launch.refreshCatalog());
  const retrying = refreshing ?? launch.refreshing;
  const page = (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingLeft: margin, paddingRight: side ? 24 : margin }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      ref={scrollRef}
      refreshControl={
        <RefreshControl
          accessibilityLabel={refreshLabel}
          colors={[theme.accent]}
          onRefresh={refresh}
          refreshing={retrying}
          tintColor={theme.accent}
        />
      }
      stickyHeaderIndices={pinned ? [1] : undefined}
      testID={testID}
    >
      <View style={lead && !pinned ? styles.lead : undefined}>{lead}</View>
      {pinned && (
        <View style={[styles.pinned, { marginHorizontal: -margin, paddingHorizontal: margin }]}>
          {pinned}
        </View>
      )}
      <View style={styles.group}>
        <PersistenceStatus />
        {children}
      </View>
    </ScrollView>
  );
  return (
    <NumericDraftScopeProvider active={isFocused}>
      <WebDocumentHead description={description} title={title} />
      <SafeAreaView edges={['top', 'right', 'left']} role="main" style={styles.safeArea}>
        <AboveKeyboard>
          <View style={[styles.header, { paddingBottom: margin > 16 ? 8 : 0, paddingHorizontal: margin }]}>
            {header}
          </View>
          <OldPricesBar day={oldPricesDay} margin={margin} onRetry={refresh} retrying={retrying} />
          {side ? (
            <View style={styles.columns}>
              <View style={styles.main}>{page}</View>
              <View style={styles.side}>
                <ScrollView
                  contentContainerStyle={[styles.sideContent, { paddingRight: margin }]}
                  keyboardShouldPersistTaps="handled"
                >
                  {side}
                </ScrollView>
              </View>
            </View>
          ) : (
            page
          )}
        </AboveKeyboard>
        {after}
      </SafeAreaView>
    </NumericDraftScopeProvider>
  );
}

/** Loading, or why there are no prices. Nothing when there are some. */
export function PriceGate() {
  const { catalogError, catalogResult, refreshCatalog, refreshing } = useLaunchState();
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  if (catalogResult) return null;
  if (!catalogError) {
    return (
      <LiveView announce="Checking today’s prices">
        <Card>
          <ActivityIndicator color={theme.accent} />
          <Text style={[ui.body, { alignSelf: 'center' }]}>Checking today’s prices…</Text>
        </Card>
      </LiveView>
    );
  }
  return (
    <LiveView>
      <Card>
        <Text accessibilityRole="header" style={ui.sectionTitle}>
          We can’t get current prices.
        </Text>
        <Text style={ui.body}>
          Check your connection and try again. After the first download, prices stay on this device.
        </Text>
        <Button
          disabled={refreshing}
          kind="primary"
          label={refreshing ? 'Trying…' : 'Try again'}
          onPress={() => void refreshCatalog()}
        />
      </Card>
    </LiveView>
  );
}

/** Said when the prices on screen were saved earlier, or came with a caution. */
export function PriceNotice() {
  const { catalogResult } = useLaunchState();
  const ui = useUiStyles();
  if (!catalogResult?.warning) return null;
  const offline = catalogResult.source === 'cache';
  return (
    <LiveView accessibilityRole="alert">
      <Card>
        <Text style={ui.rowTitle}>{offline ? 'Working offline' : 'About these prices'}</Text>
        <Text style={ui.note}>{catalogResult.warning}</Text>
        {offline && <Text style={ui.note}>Saved {formatDateTime(catalogResult.refreshedAt)}.</Text>}
      </Card>
    </LiveView>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    safeArea: { backgroundColor: theme.background, flex: 1 },
    header: { width: '100%' },
    content: { paddingBottom: 32 },
    group: { gap: 16 },
    lead: { marginBottom: 16 },
    pinned: { backgroundColor: theme.background, paddingVertical: 8 },
    columns: { flex: 1, flexDirection: 'row' },
    main: { flexBasis: 0, flexGrow: 56, flexShrink: 1, minWidth: 0 },
    side: { flexBasis: 0, flexGrow: 44, flexShrink: 1, minWidth: 0 },
    sideContent: { gap: 16, paddingBottom: 32 },
  });
}
