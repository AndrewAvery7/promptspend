import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Catalog, Model } from '@promptspend/core';

import { CountryFilter, countryName, emptyReason } from '@/components/CountryFilter';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { formatCount } from '@/lib/format';

interface ModelPickerProps {
  asOf: Date;
  catalog: Catalog;
  isFavorite: boolean;
  onChange: (model: Model) => void;
  onOpenChange: (open: boolean) => void;
  onToggleFavorite: () => void;
  /** Held by the screen, so a notice above can open the list too. */
  open: boolean;
  selected: Model;
}

export function ModelPicker({
  asOf,
  catalog,
  isFavorite,
  onChange,
  onOpenChange: setOpen,
  onToggleFavorite,
  open,
  selected,
}: ModelPickerProps) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [query, setQuery] = useState('');
  const [countries, setCountries] = useState<string[]>([]);
  const selectedRates = modelRateDisplay(selected, asOf);
  const models = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return catalog.selectableModels.filter((model) => {
      if (!catalog.inCountries(model, countries)) return false;
      if (!needle) return true;
      return `${model.displayName} ${catalog.providerName(model)} ${model.id}`.toLowerCase().includes(needle);
    });
  }, [catalog, countries, query]);

  return (
    <>
      <View style={styles.field}>
        <Text style={styles.label}>Model</Text>
        <Pressable
          accessibilityHint="Opens the searchable model catalog"
          accessibilityLabel={`${selected.displayName}, selected model. Change`}
          accessibilityRole="button"
          onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.selector, pressed && styles.pressed]}
        >
          <View style={styles.selectorCopy}>
            <Text style={styles.modelName}>{selected.displayName}</Text>
            <Text style={styles.providerName}>
              {catalog.providerName(selected)}
              {catalog.provider(selected)?.country ? ` · ${catalog.provider(selected)?.country}` : ''} ·
              {selectedRates.input}/M input · {selectedRates.output}/M output
            </Text>
            {selectedRates.promoLabel && <Text style={styles.promo}>{selectedRates.promoLabel}</Text>}
          </View>
          <Text accessibilityElementsHidden style={styles.changeLabel}>
            Change
          </Text>
        </Pressable>
        <Pressable
          accessibilityHint="Adds or removes the selected model from the local watchlist"
          accessibilityLabel={`${isFavorite ? 'Watching this model' : 'Watch this model'}, ${selected.displayName}`}
          accessibilityRole="button"
          accessibilityState={{ selected: isFavorite }}
          onPress={onToggleFavorite}
          style={({ pressed }) => [styles.watchButton, pressed && styles.pressed]}
        >
          <Text style={styles.watchButtonText}>
            {isFavorite ? 'Watching this model' : 'Watch this model'}
          </Text>
        </Pressable>
      </View>

      <Modal
        accessibilityLabel="Choose a model"
        animationType="none"
        onRequestClose={() => setOpen(false)}
        presentationStyle="pageSheet"
        visible={open}
      >
        <SafeAreaView style={styles.modalSafeArea} edges={['top', 'right', 'bottom', 'left']}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeadingCopy}>
              <Text accessibilityRole="header" style={styles.modalTitle}>
                Choose a model
              </Text>
              <Text style={styles.modalSummary}>
                {catalog.primaryModels.length} current and historical prices
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setOpen(false)}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          <TextInput
            accessibilityLabel="Search models"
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
              label="Show estimate models from these countries"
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
              const isSelected = item.id === selected.id;
              const country = catalog.provider(item)?.country;
              const rates = modelRateDisplay(item, asOf);
              return (
                <Pressable
                  accessibilityLabel={`${item.displayName}, ${catalog.providerName(item)}${country ? `, ${countryName(country)}` : ''}, ${rates.accessibility}${isSelected ? ', selected' : ''}`}
                  accessibilityRole="button"
                  onPress={() => {
                    onChange(item);
                    setOpen(false);
                    setQuery('');
                  }}
                  style={({ pressed }) => [
                    styles.modelRow,
                    isSelected && styles.modelRowSelected,
                    pressed && styles.pressed,
                  ]}
                >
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
                      {rates.promoLabel ?? (isSelected ? 'Selected' : 'input / output')}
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
    field: {
      gap: 8,
    },
    label: {
      color: theme.text,
      fontSize: 15,
      fontWeight: '600',
      lineHeight: 20,
    },
    selector: {
      alignItems: 'center',
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 12,
      minHeight: 68,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    selectorCopy: {
      flex: 1,
      gap: 4,
    },
    modelName: {
      color: theme.text,
      fontSize: 16,
      fontWeight: '700',
      lineHeight: 22,
    },
    providerName: {
      color: theme.mutedText,
      fontSize: 12,
      lineHeight: 17,
    },
    promo: { color: theme.accent, fontSize: 12, fontWeight: '900', letterSpacing: 0.4 },
    changeLabel: {
      color: theme.accent,
      fontSize: 14,
      fontWeight: '700',
    },
    pressed: {
      opacity: 0.68,
    },
    watchButton: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 4,
    },
    watchButtonText: { color: theme.accent, fontSize: 13, fontWeight: '800' },
    modalSafeArea: {
      backgroundColor: theme.background,
      flex: 1,
    },
    modalHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 16,
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 16,
    },
    modalHeadingCopy: {
      flex: 1,
      gap: 2,
    },
    modalTitle: {
      color: theme.text,
      fontSize: 24,
      fontWeight: '700',
      letterSpacing: -0.5,
      lineHeight: 30,
    },
    modalSummary: {
      color: theme.mutedText,
      fontSize: 13,
      lineHeight: 18,
    },
    closeButton: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
      minWidth: 48,
      paddingHorizontal: 8,
    },
    closeText: {
      color: theme.accent,
      fontSize: 16,
      fontWeight: '700',
    },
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
    listContent: {
      paddingBottom: 32,
      paddingHorizontal: 20,
    },
    modelRow: {
      alignItems: 'center',
      borderBottomColor: theme.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 12,
      minHeight: 72,
      paddingHorizontal: 10,
      paddingVertical: 12,
    },
    modelRowSelected: {
      backgroundColor: theme.accentSoft,
      borderRadius: 10,
    },
    modelRowCopy: {
      flex: 1,
      gap: 3,
    },
    rowName: {
      color: theme.text,
      fontSize: 15,
      fontWeight: '700',
      lineHeight: 20,
    },
    rowMeta: {
      color: theme.mutedText,
      fontSize: 12,
      lineHeight: 17,
    },
    rateBlock: {
      alignItems: 'flex-end',
      gap: 3,
    },
    rate: {
      color: theme.text,
      fontSize: 13,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
    },
    rateLabel: {
      color: theme.mutedText,
      fontSize: 12,
      textTransform: 'uppercase',
    },
    empty: {
      color: theme.mutedText,
      fontSize: 15,
      lineHeight: 22,
      paddingVertical: 40,
      textAlign: 'center',
    },
  });
}
