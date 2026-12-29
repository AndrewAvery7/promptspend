import { useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Catalog, type Model } from '@promptspend/core';

import { CountryFilter, countryName, emptyReason } from '@/components/CountryFilter';
import { MAX_COMPARISON_MODELS } from '@/lib/comparison';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { LiveText } from '@/components/Live';
import { formatCount } from '@/lib/format';

interface ComparisonModelPickerProps {
  asOf: Date;
  catalog: Catalog;
  favoriteIds: readonly string[];
  onClear: () => void;
  onSetModelsWatched: (ids: readonly string[], watched: boolean) => void;
  onToggle: (id: string) => boolean;
  selectedIds: readonly string[];
}

export function ComparisonModelPicker({
  asOf,
  catalog,
  favoriteIds,
  onClear,
  onSetModelsWatched,
  onToggle,
  selectedIds,
}: ComparisonModelPickerProps) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [countries, setCountries] = useState<string[]>([]);
  const selectedModels = useMemo(
    () => selectedIds.map((id) => catalog.get(id)).filter((model): model is Model => model !== undefined),
    [catalog, selectedIds],
  );
  const models = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // Retired models cannot be added; one already selected stays listed so it
    // can be removed.
    return catalog.primaryModels.filter((model) => {
      if (!Catalog.isSelectable(model) && !selectedIds.includes(model.id)) return false;
      if (!catalog.inCountries(model, countries)) return false;
      if (!needle) return true;
      return `${model.displayName} ${catalog.providerName(model)} ${model.id}`.toLowerCase().includes(needle);
    });
  }, [catalog, countries, query, selectedIds]);
  const allSelectedWatched = selectedIds.length > 0 && selectedIds.every((id) => favoriteIds.includes(id));

  const toggle = (id: string) => {
    if (onToggle(id)) return;
    Alert.alert(
      'Four models selected',
      'PromptSpend compares up to four models at once. Remove one of your current choices before adding another.',
    );
  };

  const chooseLabel = selectedModels.length === 0 ? 'Choose models' : 'Change comparison models';

  return (
    <>
      <View style={styles.field}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>Models to compare</Text>
          <LiveText
            announce={`${selectedModels.length} of ${MAX_COMPARISON_MODELS} models selected`}
            quiet
            style={styles.count}
          >
            {selectedModels.length} / {MAX_COMPARISON_MODELS}
          </LiveText>
        </View>

        {selectedModels.length > 0 ? (
          <View style={styles.selectedList}>
            {selectedModels.map((model, index) => (
              <Pressable
                accessibilityHint="Removes this model from the comparison"
                accessibilityLabel={`Remove ${model.displayName} from comparison`}
                accessibilityRole="button"
                key={model.id}
                onPress={() => toggle(model.id)}
                style={({ pressed }) => [styles.selectedRow, pressed && styles.pressed]}
              >
                <View style={styles.orderBadge}>
                  <Text style={styles.orderBadgeText}>{index + 1}</Text>
                </View>
                <View style={styles.selectedCopy}>
                  <Text style={styles.selectedName}>{model.displayName}</Text>
                  <Text style={styles.selectedMeta}>
                    {catalog.providerName(model)}
                    {catalog.provider(model)?.country ? ` · ${catalog.provider(model)?.country}` : ''}
                  </Text>
                </View>
                <Text accessibilityElementsHidden style={styles.removeLabel}>
                  Remove
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.emptySelection}>
            <Text style={styles.emptySelectionTitle}>Choose at least two models</Text>
            <Text style={styles.emptySelectionText}>
              Every choice will be priced against exactly the same workload.
            </Text>
          </View>
        )}

        <Pressable
          accessibilityHint="Opens the searchable model catalog for multi-selection"
          accessibilityLabel={`${chooseLabel}. ${selectedModels.length} of ${MAX_COMPARISON_MODELS} selected.`}
          accessibilityRole="button"
          onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.chooseButton, pressed && styles.pressed]}
        >
          <Text style={styles.chooseButtonText}>{chooseLabel}</Text>
        </Pressable>
        {selectedModels.length > 0 && (
          <View style={styles.secondaryActions}>
            <Pressable
              accessibilityHint="Adds or removes every selected model from the local watchlist"
              accessibilityRole="button"
              accessibilityState={{ selected: allSelectedWatched }}
              onPress={() => onSetModelsWatched(selectedIds, !allSelectedWatched)}
              style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
            >
              <Text style={styles.watchText}>
                {allSelectedWatched ? 'Stop watching selected' : 'Watch selected models'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityHint="Removes every model but keeps the current workload"
              accessibilityRole="button"
              onPress={onClear}
              style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
            >
              <Text style={styles.clearButtonText}>Clear all models</Text>
            </Pressable>
          </View>
        )}
      </View>

      <Modal
        accessibilityLabel="Compare models"
        animationType="none"
        onRequestClose={() => setOpen(false)}
        presentationStyle="pageSheet"
        visible={open}
      >
        <SafeAreaView style={styles.modalSafeArea} edges={['top', 'right', 'bottom', 'left']}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeadingCopy}>
              <Text accessibilityRole="header" style={styles.modalTitle}>
                Compare models
              </Text>
              <LiveText quiet style={styles.modalSummary}>
                Select up to four · {selectedModels.length} selected
              </LiveText>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                setQuery('');
              }}
              style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
            >
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>

          <TextInput
            accessibilityLabel="Search comparison models"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder="Search model or provider"
            placeholderTextColor={theme.mutedText}
            returnKeyType="search"
            style={styles.search}
            value={query}
          />

          <View style={styles.countryFilter}>
            <CountryFilter
              countries={catalog.countries()}
              label="Show comparison models from these countries"
              onChange={setCountries}
              selected={countries}
            />
          </View>

          <FlatList
            contentContainerStyle={styles.listContent}
            data={models}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            keyExtractor={(model) => model.id}
            ListEmptyComponent={<Text style={styles.empty}>{emptyReason(query, countries)}</Text>}
            renderItem={({ item }) => {
              const isSelected = selectedIds.includes(item.id);
              const isAtLimit = selectedIds.length >= MAX_COMPARISON_MODELS && !isSelected;
              const country = catalog.provider(item)?.country;
              const rates = modelRateDisplay(item, asOf);
              return (
                <Pressable
                  aria-checked={isSelected}
                  accessibilityHint={
                    isAtLimit
                      ? 'Remove one selected model before adding this model'
                      : isSelected
                        ? 'Removes this model from the comparison'
                        : 'Adds this model to the comparison'
                  }
                  accessibilityLabel={`${item.displayName}, ${catalog.providerName(item)}${country ? `, ${countryName(country)}` : ''}, ${rates.accessibility}${isSelected ? ', selected for comparison' : ''}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSelected, disabled: isAtLimit }}
                  disabled={isAtLimit}
                  onPress={() => toggle(item.id)}
                  style={({ pressed }) => [
                    styles.modelRow,
                    isSelected && styles.modelRowSelected,
                    isAtLimit && styles.modelRowAtLimit,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
                    <Text style={styles.checkmark}>{isSelected ? '✓' : ''}</Text>
                  </View>
                  <View style={styles.modelRowCopy}>
                    <Text style={styles.rowName}>{item.displayName}</Text>
                    <Text style={styles.rowMeta}>
                      {catalog.providerName(item)}
                      {country ? ` · ${country}` : ''} · {formatCount(item.contextWindow)} context
                    </Text>
                  </View>
                  <View style={styles.rateBlock}>
                    <Text style={styles.rate}>
                      {rates.input} / {rates.output}
                    </Text>
                    <Text style={[styles.rateLabel, rates.promoLabel && styles.promo]}>
                      {isAtLimit ? 'Limit reached' : (rates.promoLabel ?? 'input / output')}
                    </Text>
                  </View>
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    field: { gap: 10 },
    labelRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    label: { color: theme.text, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    count: { color: theme.accent, fontSize: 13, fontWeight: '800' },
    selectedList: {
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      overflow: 'hidden',
    },
    selectedRow: {
      alignItems: 'center',
      backgroundColor: theme.surfaceRaised,
      borderBottomColor: theme.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 10,
      minHeight: 58,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    orderBadge: {
      alignItems: 'center',
      backgroundColor: theme.accentSoft,
      borderRadius: 8,
      height: 28,
      justifyContent: 'center',
      width: 28,
    },
    orderBadgeText: { color: theme.accent, fontSize: 12, fontWeight: '800' },
    selectedCopy: { flex: 1, gap: 2 },
    selectedName: { color: theme.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
    selectedMeta: { color: theme.mutedText, fontSize: 12, lineHeight: 16 },
    removeLabel: { color: theme.accent, fontSize: 12, fontWeight: '700' },
    emptySelection: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderStyle: 'dashed',
      borderWidth: 1,
      gap: 4,
      padding: 14,
    },
    emptySelectionTitle: { color: theme.text, fontSize: 14, fontWeight: '700' },
    emptySelectionText: { color: theme.mutedText, fontSize: 12, lineHeight: 18 },
    chooseButton: {
      alignItems: 'center',
      borderColor: theme.accent,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 16,
    },
    chooseButtonText: { color: theme.accent, fontSize: 14, fontWeight: '800' },
    clearButton: {
      alignItems: 'center',
      alignSelf: 'center',
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 12,
    },
    secondaryActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    watchText: { color: theme.accent, fontSize: 13, fontWeight: '800' },
    clearButtonText: { color: theme.mutedText, fontSize: 13, fontWeight: '700' },
    pressed: { opacity: 0.68 },
    modalSafeArea: { backgroundColor: theme.background, flex: 1 },
    modalHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 16,
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 16,
    },
    modalHeadingCopy: { flex: 1, gap: 2 },
    modalTitle: { color: theme.text, fontSize: 24, fontWeight: '700', letterSpacing: -0.5, lineHeight: 30 },
    modalSummary: { color: theme.mutedText, fontSize: 13, lineHeight: 18 },
    doneButton: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
      minWidth: 48,
      paddingHorizontal: 8,
    },
    doneText: { color: theme.accent, fontSize: 16, fontWeight: '700' },
    search: {
      backgroundColor: theme.surface,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      color: theme.text,
      fontSize: 16,
      marginBottom: 12,
      marginHorizontal: 20,
      minHeight: 52,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    countryFilter: { paddingHorizontal: 20 },
    listContent: { paddingBottom: 32, paddingHorizontal: 20 },
    modelRow: {
      alignItems: 'center',
      borderBottomColor: theme.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 10,
      minHeight: 76,
      paddingHorizontal: 8,
      paddingVertical: 12,
    },
    modelRowSelected: { backgroundColor: theme.accentSoft, borderRadius: 10 },
    modelRowAtLimit: { backgroundColor: theme.surfaceRaised },
    checkbox: {
      alignItems: 'center',
      borderColor: theme.borderStrong,
      borderRadius: 7,
      borderWidth: 1,
      height: 28,
      justifyContent: 'center',
      width: 28,
    },
    checkboxSelected: { backgroundColor: theme.accent, borderColor: theme.accent },
    checkmark: { color: theme.onAccent, fontSize: 16, fontWeight: '800' },
    modelRowCopy: { flex: 1, gap: 3 },
    rowName: { color: theme.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
    rowMeta: { color: theme.mutedText, fontSize: 12, lineHeight: 17 },
    rateBlock: { alignItems: 'flex-end', gap: 3 },
    rate: { color: theme.text, fontSize: 13, fontVariant: ['tabular-nums'], fontWeight: '700' },
    rateLabel: { color: theme.mutedText, fontSize: 12, textTransform: 'uppercase' },
    promo: { color: theme.accent, fontWeight: '900' },
    empty: { color: theme.mutedText, fontSize: 15, lineHeight: 22, paddingVertical: 40, textAlign: 'center' },
  });
}
