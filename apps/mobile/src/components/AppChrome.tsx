import Ionicons from '@/components/Icon';
import { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ColorValue,
  type ViewStyle,
} from 'react-native';

import { AppText as Text, TYPE_ROLES } from '@/components/AppText';
import { effectivePricing, isSpecialized, type Catalog, type Model } from '@promptspend/core';

import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { formatRate } from '@/lib/format';

export const COMPACT_GLOBAL_ACTION_HEIGHT = 48;
export const COMPACT_GLOBAL_ACTION_STYLE = {
  alignSelf: 'stretch',
  flexGrow: 0,
  flexShrink: 0,
  flexWrap: 'nowrap',
  minHeight: COMPACT_GLOBAL_ACTION_HEIGHT,
  width: '100%',
} satisfies ViewStyle;

export function PricingTicker({
  asOf = new Date(),
  catalog,
  onOpenData,
}: {
  asOf?: Date;
  catalog: Catalog;
  onOpenData: () => void;
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const items = useMemo(() => buildTickerItems(catalog, asOf), [asOf, catalog]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (paused || reduceMotion || items.length < 2) return;
    const timer = setInterval(() => {
      setActiveIndex((current) => (current + 1) % items.length);
    }, 4200);
    return () => clearInterval(timer);
  }, [items.length, paused, reduceMotion]);

  const activeItem = items[activeIndex % Math.max(1, items.length)];
  if (!activeItem) return null;

  return (
    <View accessibilityLabel="Recent pricing highlights" style={styles.ticker}>
      <Pressable
        accessibilityHint={
          activeItem.key === 'flagged' ? 'Opens Data and Alerts' : 'Shows the next highlight'
        }
        accessibilityRole="button"
        android_ripple={{ color: theme.accentSoft }}
        onPress={() => {
          if (activeItem.key === 'flagged') onOpenData();
          else setActiveIndex((current) => (current + 1) % items.length);
        }}
        style={styles.tickerItem}
      >
        <Text numberOfLines={2} style={styles.tickerText}>
          {activeItem.text}
        </Text>
      </Pressable>
      <Pressable
        accessibilityHint={
          reduceMotion ? 'Automatic movement is already disabled by Reduce Motion' : undefined
        }
        accessibilityRole="button"
        accessibilityState={{ disabled: reduceMotion }}
        android_ripple={{ color: theme.accentSoft }}
        disabled={reduceMotion}
        onPress={() => setPaused((value) => !value)}
        style={[styles.tickerPause, reduceMotion && styles.disabled]}
      >
        <Text style={styles.tickerPauseText}>
          {reduceMotion ? 'Motion off' : paused ? 'Resume' : 'Pause'}
        </Text>
      </Pressable>
    </View>
  );
}

/** Holds the ticker's place while prices load, so nothing below it jumps. */
export function PricingTickerSpace({ label }: { label?: string }) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={[styles.ticker, { minHeight: 54 }, !label && { opacity: 0 }]}>
      {label && (
        <View style={styles.tickerItem}>
          <Text style={styles.tickerText}>{label}</Text>
        </View>
      )}
    </View>
  );
}

export function GlobalActions({
  onAppearance,
  onSearch,
  onTour,
}: {
  onAppearance: () => void;
  onSearch: () => void;
  onTour: () => void;
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { width } = useWindowDimensions();
  const compact = isCompactAppChrome(width);
  return (
    <View style={[styles.globalActions, compact && styles.globalActionsCompact]}>
      <MiniAction
        compact={compact}
        icon="search-outline"
        label="Search"
        onPress={onSearch}
        rippleColor={theme.accentSoft}
        styles={styles}
      />
      <MiniAction
        compact={compact}
        icon="map-outline"
        label="Guide"
        onPress={onTour}
        rippleColor={theme.accentSoft}
        styles={styles}
      />
      <MiniAction
        compact={compact}
        icon="color-palette-outline"
        label="Color"
        onPress={onAppearance}
        rippleColor={theme.accentSoft}
        styles={styles}
      />
    </View>
  );
}

export function isCompactAppChrome(width: number): boolean {
  return width < 520;
}

export function buildTickerItems(catalog: Catalog, asOf: Date = new Date()): { key: string; text: string }[] {
  const items: { key: string; text: string }[] = [];
  // General-purpose models only: a specialized one (healthcare, legal, …) is
  // not a choice these headlines rank.
  const general = catalog.selectableModels.filter((model) => !isSpecialized(model));
  const cheapest = [...general]
    .filter((model) => effectivePricing(model.pricing, asOf).input > 0)
    .sort((a, b) => effectivePricing(a.pricing, asOf).input - effectivePricing(b.pricing, asOf).input)[0];
  if (cheapest)
    items.push({
      key: 'cheapest',
      text: `CHEAPEST INPUT TODAY · ${cheapest.displayName} ${formatRate(effectivePricing(cheapest.pricing, asOf).input)}/M`,
    });
  const spread = effectiveSpread(general, asOf);
  if (spread)
    items.push({
      key: 'spread',
      text: `BLENDED PRICE SPREAD · ${Math.round(spread.multiple)}× · ${spread.cheapest.displayName} → ${spread.priciest.displayName}`,
    });
  [...catalog.selectableModels]
    .filter((model) => model.releaseDate)
    .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
    .slice(0, 2)
    .forEach((model) => {
      items.push({
        key: `new-${model.id}`,
        text: `▲ TRACKED · ${model.displayName} · ${formatRate(effectivePricing(model.pricing, asOf).input)}/${formatRate(effectivePricing(model.pricing, asOf).output)} per 1M${effectivePricing(model.pricing, asOf) !== model.pricing ? ' · INTRO PRICE' : ''}`,
      });
    });
  const flagged = catalog.models.filter((model) => model.provenance.needsReview).length;
  if (flagged > 0)
    items.push({ key: 'flagged', text: `Δ ${flagged} FLAGGED · sources disagree · open Data & Alerts` });
  items.push({
    key: 'coverage',
    text: `${catalog.primaryModels.length} MODELS · ${catalog.providers.length} PROVIDERS · re-checked every morning`,
  });
  items.push({ key: 'alerts', text: 'FOLLOW PRICE CHANGES · feed and email options in Data & Alerts' });
  return items;
}

function effectiveSpread(models: readonly Model[], asOf: Date) {
  const priced = models
    .filter((model) => model.provenance.stale !== true)
    .map((model) => {
      const pricing = effectivePricing(model.pricing, asOf);
      return { model, rate: 0.75 * pricing.input + 0.25 * pricing.output };
    })
    .filter((item) => item.rate > 0)
    .sort((a, b) => a.rate - b.rate);
  const cheapest = priced[0];
  const priciest = priced.at(-1);
  if (!cheapest || !priciest || cheapest === priciest) return null;
  return { cheapest: cheapest.model, multiple: priciest.rate / cheapest.rate, priciest: priciest.model };
}

type Styles = ReturnType<typeof createStyles>;

function MiniAction({
  compact,
  icon,
  label,
  onPress,
  rippleColor,
  styles,
}: {
  compact: boolean;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  rippleColor: ColorValue;
  styles: Styles;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={{ color: rippleColor }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.miniAction,
        compact && styles.miniActionCompact,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons color={styles.miniActionText.color as string} name={icon} size={17} />
      <Text style={styles.miniActionText}>{label}</Text>
    </Pressable>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    pressed: { opacity: 0.68 },
    disabled: { opacity: 0.62 },
    ticker: {
      alignItems: 'center',
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: 'row',
      overflow: 'hidden',
    },
    tickerItem: { flex: 1, justifyContent: 'center', minHeight: 52, paddingHorizontal: 14 },
    tickerText: { color: theme.text, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, lineHeight: 16 },
    tickerPause: {
      alignItems: 'center',
      borderLeftColor: theme.border,
      borderLeftWidth: 1,
      justifyContent: 'center',
      minHeight: 52,
      paddingHorizontal: 10,
    },
    tickerPauseText: { color: theme.accent, ...TYPE_ROLES.caption, fontWeight: '600' },
    globalActions: {
      alignItems: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'flex-end',
    },
    globalActionsCompact: COMPACT_GLOBAL_ACTION_STYLE,
    miniAction: {
      alignItems: 'center',
      borderColor: theme.borderStrong,
      borderRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 5,
      justifyContent: 'center',
      minHeight: 48,
      overflow: 'hidden',
      paddingVertical: 10,
      paddingHorizontal: 10,
    },
    miniActionCompact: { flex: 1, minWidth: 0, paddingHorizontal: 6 },
    miniActionText: { color: theme.text, ...TYPE_ROLES.label, fontWeight: '600' },
  });
}
