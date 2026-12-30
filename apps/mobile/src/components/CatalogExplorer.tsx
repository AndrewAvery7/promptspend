import * as WebBrowser from 'expo-web-browser';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/AppText';
import { CountryBadge } from '@/components/CountryBadge';
import { SpecialtyBadge } from '@/components/SpecialtyBadge';
import {
  Catalog,
  checkedPhrase,
  effectivePricing,
  modelSlug,
  sourceName,
  specialtyInfo,
  specialtyNote,
  type Model,
} from '@promptspend/core';

import { CountryFilter, countryName, emptyReason } from '@/components/CountryFilter';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { PriceHistoryBlock } from '@/components/PriceHistoryBlock';
import { LiveText } from '@/components/Live';
import { formatContext } from '@/lib/format';

type SortKey = 'name' | 'provider' | 'input' | 'output' | 'context';
const CATALOG_PAGE_SIZE = 20;

interface CatalogExplorerProps {
  asOf: Date;
  catalog: Catalog;
  favoriteIds: readonly string[];
  /** The page name of a model whose website link opened the app. */
  linkedModel?: string;
  onLinkedModelClosed?: () => void;
  onToggleFavorite: (id: string) => void;
  onToggle: (id: string) => boolean;
  selectedIds: readonly string[];
}

export function CatalogExplorer({
  asOf,
  catalog,
  favoriteIds,
  linkedModel,
  onLinkedModelClosed,
  onToggle,
  onToggleFavorite,
  selectedIds,
}: CatalogExplorerProps) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [query, setQuery] = useState('');
  const [countries, setCountries] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey>('name');
  const [showInactive, setShowInactive] = useState(false);
  const [chosen, setChosen] = useState<Model | null>(null);
  const linked = useMemo(
    () => (linkedModel ? catalog.models.find((model) => modelSlug(model.id) === linkedModel) : undefined),
    [catalog, linkedModel],
  );
  const detail = chosen ?? linked ?? null;
  const closeDetail = () => {
    setChosen(null);
    if (linkedModel) onLinkedModelClosed?.();
  };
  const [chartWidth, setChartWidth] = useState(0);
  const [visibleCount, setVisibleCount] = useState(CATALOG_PAGE_SIZE);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const countryOptions = useMemo(() => catalog.countries(), [catalog]);

  const models = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return catalog.models
      .filter((model) => !model.aliasOf)
      .filter((model) => catalog.inCountries(model, countries))
      .filter((model) => showInactive || (model.status === 'current' && model.provenance.stale !== true))
      .filter(
        (model) =>
          !needle ||
          `${model.displayName} ${catalog.providerName(model)} ${model.id} ${specialtyInfo(model)?.label ?? ''}`
            .toLowerCase()
            .includes(needle),
      )
      .sort((a, b) => compareModel(a, b, sort, catalog, asOf));
  }, [asOf, catalog, countries, query, showInactive, sort]);
  const inScopePrimary = useMemo(
    // Specialized models (healthcare, legal, …) are never scored or charted, and
    // are not counted as "unscored": the chart compares general-purpose models.
    () =>
      catalog.primaryModels.filter(
        (model) => catalog.inCountries(model, countries) && specialtyInfo(model) === undefined,
      ),
    [catalog, countries],
  );
  const scored = useMemo(
    () =>
      inScopePrimary.filter(
        (model) =>
          model.capabilityIndex !== undefined &&
          effectiveBlendedRate(model, asOf) > 0 &&
          model.provenance.stale !== true,
      ),
    [asOf, inScopePrimary],
  );
  const unscored = inScopePrimary.length - scored.length;

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>FULL CATALOG</Text>
        <Text accessibilityRole="header" style={styles.title}>
          Explore every tracked model
        </Text>
        <Text style={styles.body}>
          The shortlist above prices your current workload. This catalog adds the website’s full discovery,
          provenance, and illustrative Value Map.
        </Text>
      </View>

      <CountryFilter
        countries={countryOptions}
        label="Show catalog models from these countries"
        onChange={(value) => {
          setCountries(value);
          setVisibleCount(CATALOG_PAGE_SIZE);
        }}
        selected={countries}
      />

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.cardTitle}>
          Capability versus price
        </Text>
        <Text style={styles.body}>
          Horizontal: blended list price per 1M tokens on a logarithmic scale. Vertical: an illustrative 0–100
          capability index, not a benchmark guarantee.
        </Text>
        {scored.length > 0 ? (
          <>
            <View
              accessibilityLabel={`Value map with ${scored.length} scored models. ${unscored} models are not scored and remain available in the list.`}
              onLayout={(event) => setChartWidth(event.nativeEvent.layout.width)}
              style={styles.chart}
            >
              <Text style={styles.chartTop}>Higher illustrative capability</Text>
              {chartWidth > 0 &&
                scored.map((model) => {
                  const point = chartPoint(model, scored, chartWidth, asOf);
                  const selected = selectedIds.includes(model.id);
                  const disabled = !selected && selectedIds.length >= 4;
                  return (
                    <Pressable
                      accessibilityHint="Adds or removes this model from the four-model shortlist"
                      accessibilityLabel={`${model.displayName}, capability ${model.capabilityIndex}, ${modelRateDisplay(model, asOf).accessibility}${selected ? ', selected' : ''}`}
                      accessibilityRole="button"
                      accessibilityState={{ disabled, selected }}
                      disabled={disabled}
                      key={model.id}
                      onPress={() => onToggle(model.id)}
                      style={[styles.pointTarget, { left: point.left - 14, top: point.top - 14 }]}
                    >
                      <View style={[styles.point, selected && styles.pointSelected]} />
                    </Pressable>
                  );
                })}
              <Text style={styles.chartBottom}>Lower cost ← blended price → Higher cost</Text>
            </View>
            <Text style={styles.note}>
              {scored.length} scored · {unscored} unscored. The structured catalog below is the accessible
              source of truth for every model.
            </Text>
          </>
        ) : (
          <LiveText style={styles.empty}>
            {countries.length > 0
              ? `No model from ${countries.map(countryName).join(' or ')} carries a capability estimate.`
              : 'No catalog model carries a capability estimate.'}{' '}
            Every matching model remains available in the catalog below.
          </LiveText>
        )}
      </View>

      <View style={styles.card}>
        <TextInput
          accessibilityLabel="Search the model catalog"
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(value) => {
            setQuery(value);
            setVisibleCount(CATALOG_PAGE_SIZE);
          }}
          placeholder="Search models or providers…"
          placeholderTextColor={theme.mutedText}
          style={styles.search}
          value={query}
        />
        <ScrollView contentContainerStyle={styles.sortRow} horizontal showsHorizontalScrollIndicator={false}>
          {(['name', 'provider', 'input', 'output', 'context'] as SortKey[]).map((key) => (
            <Pressable
              aria-checked={sort === key}
              accessibilityRole="radio"
              accessibilityState={{ checked: sort === key }}
              key={key}
              onPress={() => {
                setSort(key);
                setVisibleCount(CATALOG_PAGE_SIZE);
              }}
              style={({ pressed }) => [
                styles.sortButton,
                sort === key && styles.sortButtonActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.sortText, sort === key && styles.sortTextActive]}>{key}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchTitle}>Show legacy, deprecated, and unlisted</Text>
            <Text style={styles.note}>
              Off by default so the catalog starts with purchasable current models.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Show legacy, deprecated, and unlisted models"
            ios_backgroundColor={theme.border}
            onValueChange={(value) => {
              setShowInactive(value);
              setVisibleCount(CATALOG_PAGE_SIZE);
            }}
            trackColor={{ false: theme.border, true: theme.accent }}
            value={showInactive}
          />
        </View>
        <LiveText quiet style={styles.note}>
          Showing {Math.min(visibleCount, models.length)} of {models.length} matching models
        </LiveText>
        {models.slice(0, visibleCount).map((model) => {
          const selected = selectedIds.includes(model.id);
          const country = catalog.provider(model)?.country;
          const rates = modelRateDisplay(model, asOf);
          return (
            <View key={model.id} style={styles.modelRow}>
              <View style={styles.modelHeader}>
                <View style={styles.modelCopy}>
                  <Text style={styles.modelName}>{model.displayName}</Text>
                  <Text style={styles.provider}>
                    {catalog.providerName(model)}
                    {country ? ` · ${country}` : ''} · {model.status}
                    {model.provenance.stale ? ' · unlisted' : ''}
                  </Text>
                  <SpecialtyBadge model={model} />
                </View>
                <Pressable
                  aria-checked={selected}
                  accessibilityHint="Adds or removes this model from the four-model shortlist"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected, disabled: !selected && selectedIds.length >= 4 }}
                  disabled={!selected && selectedIds.length >= 4}
                  onPress={() => onToggle(model.id)}
                  style={({ pressed }) => [
                    styles.selectButton,
                    selected && styles.selectButtonActive,
                    !selected && selectedIds.length >= 4 && styles.selectButtonDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.selectText,
                      selected && styles.selectTextActive,
                      !selected && selectedIds.length >= 4 && styles.selectTextDisabled,
                    ]}
                  >
                    {selected ? 'Selected' : selectedIds.length >= 4 ? 'Limit 4' : 'Compare'}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.rates}>
                <Text style={styles.rate}>{rates.input} input</Text>
                <Text style={styles.rate}>{rates.output} output</Text>
                <Text style={styles.rate}>{formatContext(model.contextWindow)} context</Text>
              </View>
              <CountryBadge country={country} />
              {rates.promoLabel && (
                <Text style={styles.promo}>
                  {rates.promoLabel} · {rates.standardLabel}
                </Text>
              )}
              <Text style={styles.note}>
                {sourceName(model.provenance)}
                {model.provenance.needsReview ? ' · CHECK' : ''} · {checkedPhrase(model.provenance)}
              </Text>
              <View style={styles.modelActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSourceError(null);
                    setChosen(model);
                  }}
                  style={({ pressed }) => [styles.detailButton, pressed && styles.pressed]}
                >
                  <Text style={styles.detailText}>Details and source</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel={`${favoriteIds.includes(model.id) ? 'Watching' : 'Watch'} ${model.displayName}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: favoriteIds.includes(model.id) }}
                  onPress={() => onToggleFavorite(model.id)}
                  style={({ pressed }) => [styles.watchButton, pressed && styles.pressed]}
                >
                  <Ionicons
                    color={theme.accent}
                    name={favoriteIds.includes(model.id) ? 'bookmark' : 'bookmark-outline'}
                    size={18}
                  />
                  <Text style={styles.watchText}>
                    {favoriteIds.includes(model.id) ? 'Watching' : 'Watch'}
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}
        {visibleCount < models.length && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setVisibleCount((count) => count + CATALOG_PAGE_SIZE)}
            style={({ pressed }) => [styles.sourceButton, pressed && styles.pressed]}
          >
            <Text style={styles.sourceText}>
              Show next {Math.min(CATALOG_PAGE_SIZE, models.length - visibleCount)} models
            </Text>
          </Pressable>
        )}
        {models.length === 0 && (
          <LiveText style={styles.empty}>
            {emptyReason(query, countries)}
            {!showInactive ? ' Turn on legacy models to include retired and unlisted entries.' : ''}
          </LiveText>
        )}
      </View>

      <Modal
        accessibilityLabel={detail ? `${detail.displayName} details` : 'Model details'}
        animationType="none"
        onRequestClose={closeDetail}
        transparent
        visible={detail !== null}
      >
        <View style={styles.backdrop}>
          <Pressable
            accessibilityLabel="Dismiss model details"
            accessibilityRole="button"
            onPress={closeDetail}
            style={StyleSheet.absoluteFill}
          />
          <ScrollView
            accessibilityViewIsModal
            style={{ maxHeight: Math.max(100, height - insets.top - 24), backgroundColor: theme.surface }}
            contentContainerStyle={[styles.sheet, { paddingBottom: Math.max(30, insets.bottom + 16) }]}
          >
            {detail && (
              <>
                <View style={styles.sheetHeader}>
                  <Text accessibilityRole="header" style={styles.title}>
                    {detail.displayName}
                  </Text>
                  <Pressable accessibilityRole="button" onPress={closeDetail} style={styles.close}>
                    <Text style={styles.detailText}>Close</Text>
                  </Pressable>
                </View>
                <Text style={styles.body}>
                  {catalog.providerName(detail)} · {detail.status} ·{' '}
                  {detail.capabilities.reasoning ? 'reasoning' : 'standard'} ·{' '}
                  {detail.capabilities.vision ? 'vision' : 'text'}
                </Text>
                <Text style={styles.body}>
                  Input {modelRateDisplay(detail, asOf).input}/M · Output{' '}
                  {modelRateDisplay(detail, asOf).output}/M · Context {formatContext(detail.contextWindow)}
                </Text>
                {modelRateDisplay(detail, asOf).promoLabel && (
                  <Text style={styles.promo}>
                    {modelRateDisplay(detail, asOf).promoLabel} ·{' '}
                    {modelRateDisplay(detail, asOf).standardLabel}
                  </Text>
                )}
                {specialtyInfo(detail) && (
                  <>
                    <SpecialtyBadge model={detail} />
                    <Text style={styles.body}>
                      {specialtyNote(detail, catalog.twinOf(detail))}{' '}
                      {detail.access ?? specialtyInfo(detail)?.access}
                    </Text>
                  </>
                )}
                {detail.limitsNote && <Text style={styles.body}>{detail.limitsNote}</Text>}
                <Text style={styles.body}>
                  {sourceName(detail.provenance)}, {checkedPhrase(detail.provenance)}.
                </Text>
                {detail.provenance.reviewNote && (
                  <Text style={styles.warning}>{detail.provenance.reviewNote}</Text>
                )}
                <PriceHistoryBlock modelId={detail.id} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: favoriteIds.includes(detail.id) }}
                  onPress={() => onToggleFavorite(detail.id)}
                  style={({ pressed }) => [styles.watchDetailButton, pressed && styles.pressed]}
                >
                  <Ionicons
                    color={theme.accent}
                    name={favoriteIds.includes(detail.id) ? 'bookmark' : 'bookmark-outline'}
                    size={20}
                  />
                  <Text style={styles.detailText}>
                    {favoriteIds.includes(detail.id) ? 'Remove from watchlist' : 'Add to watchlist'}
                  </Text>
                </Pressable>
                {(detail.provenance.verifiedUrl ?? catalog.provider(detail)?.pricingUrl) && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => {
                      setSourceError(null);
                      void WebBrowser.openBrowserAsync(
                        (detail.provenance.verifiedUrl ?? catalog.provider(detail)?.pricingUrl)!,
                      ).catch(() => setSourceError('The pricing source could not open. Please try again.'));
                    }}
                    style={({ pressed }) => [styles.sourceButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.sourceText}>Open published pricing source ↗</Text>
                  </Pressable>
                )}
                {sourceError && (
                  <LiveText accessibilityRole="alert" style={styles.warning}>
                    {sourceError}
                  </LiveText>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function compareModel(a: Model, b: Model, key: SortKey, catalog: Catalog, asOf: Date): number {
  if (key === 'provider')
    return (
      catalog.providerName(a).localeCompare(catalog.providerName(b)) ||
      a.displayName.localeCompare(b.displayName)
    );
  if (key === 'input')
    return (
      effectivePricing(a.pricing, asOf).input - effectivePricing(b.pricing, asOf).input ||
      a.displayName.localeCompare(b.displayName)
    );
  if (key === 'output')
    return (
      effectivePricing(a.pricing, asOf).output - effectivePricing(b.pricing, asOf).output ||
      a.displayName.localeCompare(b.displayName)
    );
  if (key === 'context')
    return b.contextWindow - a.contextWindow || a.displayName.localeCompare(b.displayName);
  return a.displayName.localeCompare(b.displayName);
}

function effectiveBlendedRate(model: Model, asOf: Date): number {
  const pricing = effectivePricing(model.pricing, asOf);
  return 0.75 * pricing.input + 0.25 * pricing.output;
}

function chartPoint(model: Model, models: Model[], width: number, asOf: Date): { left: number; top: number } {
  const rates = models.map((item) => effectiveBlendedRate(item, asOf)).filter((rate) => rate > 0);
  const min = Math.log10(Math.min(...rates));
  const max = Math.log10(Math.max(...rates));
  const x = max === min ? 0.5 : (Math.log10(effectiveBlendedRate(model, asOf)) - min) / (max - min);
  const y = (model.capabilityIndex ?? 0) / 100;
  return { left: 10 + x * Math.max(0, width - 34), top: 26 + (1 - y) * 184 };
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    pressed: { opacity: 0.68 },
    section: { gap: 16 },
    heading: { gap: 8 },
    eyebrow: { color: theme.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1.2 },
    title: { color: theme.text, flex: 1, fontSize: 24, fontWeight: '800', lineHeight: 30 },
    body: { color: theme.mutedText, fontSize: 14, lineHeight: 21 },
    card: {
      backgroundColor: theme.surface,
      borderColor: theme.borderStrong,
      borderRadius: 16,
      borderWidth: 1,
      gap: 12,
      padding: 18,
    },
    cardTitle: { color: theme.text, fontSize: 19, fontWeight: '800', lineHeight: 25 },
    note: { color: theme.mutedText, fontSize: 12, lineHeight: 16 },
    empty: { color: theme.mutedText, fontSize: 14, lineHeight: 21, paddingVertical: 16, textAlign: 'center' },
    chart: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      height: 252,
      overflow: 'hidden',
    },
    chartTop: { color: theme.mutedText, fontSize: 12, left: 10, position: 'absolute', top: 7 },
    chartBottom: { bottom: 7, color: theme.mutedText, fontSize: 12, left: 10, position: 'absolute' },
    pointTarget: {
      alignItems: 'center',
      height: 44,
      justifyContent: 'center',
      position: 'absolute',
      width: 44,
    },
    point: {
      backgroundColor: theme.mutedText,
      borderColor: theme.surface,
      borderRadius: 8,
      borderWidth: 2,
      height: 16,
      width: 16,
    },
    pointSelected: {
      backgroundColor: theme.accent,
      borderColor: theme.accent,
      borderRadius: 10,
      height: 20,
      width: 20,
    },
    search: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      color: theme.text,
      fontSize: 15,
      minHeight: 52,
      paddingHorizontal: 14,
    },
    sortRow: { gap: 7 },
    sortButton: {
      alignItems: 'center',
      borderColor: theme.border,
      borderRadius: 8,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 13,
    },
    sortButtonActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    sortText: { color: theme.text, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
    sortTextActive: { color: theme.onAccent },
    switchRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    switchCopy: { flex: 1, gap: 3 },
    switchTitle: { color: theme.text, fontSize: 14, fontWeight: '700' },
    modelRow: {
      borderTopColor: theme.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      gap: 9,
      paddingTop: 14,
    },
    modelHeader: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    modelActions: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
      justifyContent: 'space-between',
    },
    watchButton: { alignItems: 'center', flexDirection: 'row', gap: 5, minHeight: 48, paddingHorizontal: 4 },
    watchText: { color: theme.accent, fontSize: 12, fontWeight: '800' },
    watchDetailButton: {
      alignItems: 'center',
      borderColor: theme.accent,
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 14,
    },
    modelCopy: { flex: 1, gap: 2 },
    modelName: { color: theme.text, fontSize: 15, fontWeight: '800', lineHeight: 20 },
    provider: { color: theme.mutedText, fontSize: 12 },
    selectButton: {
      alignItems: 'center',
      borderColor: theme.accent,
      borderRadius: 8,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 11,
    },
    selectButtonActive: { backgroundColor: theme.accent },
    selectButtonDisabled: { backgroundColor: theme.surfaceRaised, borderColor: theme.borderStrong },
    selectText: { color: theme.accent, fontSize: 12, fontWeight: '800' },
    selectTextActive: { color: theme.onAccent },
    selectTextDisabled: { color: theme.mutedText },
    rates: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    rate: { color: theme.text, fontSize: 12, fontVariant: ['tabular-nums'], fontWeight: '700' },
    promo: { color: theme.accent, fontSize: 12, fontWeight: '900', lineHeight: 16 },
    detailButton: { alignItems: 'flex-start', justifyContent: 'center', minHeight: 44 },
    detailText: { color: theme.accent, fontSize: 12, fontWeight: '800' },
    backdrop: { backgroundColor: 'rgba(0,0,0,0.48)', flex: 1, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: theme.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      gap: 14,
      padding: 20,
      paddingBottom: 30,
    },
    sheetHeader: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    close: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 },
    warning: { color: theme.warning, fontSize: 13, lineHeight: 19 },
    sourceButton: {
      alignItems: 'center',
      backgroundColor: theme.accent,
      borderRadius: 10,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 14,
    },
    sourceText: { color: theme.onAccent, fontSize: 14, fontWeight: '800' },
  });
}
