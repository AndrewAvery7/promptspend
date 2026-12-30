import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import type { Catalog, Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { CountryFilter, countryName, emptyReason } from '@/components/CountryFilter';
import Icon from '@/components/Icon';
import { LiveText } from '@/components/Live';
import { Sheet } from '@/components/Sheet';
import { Button, Card, Pill, Row, SectionTitle, useLargeText, useUiStyles } from '@/components/ui';
import { MAX_COMPARISON_MODELS } from '@/lib/comparison';
import { formatContext, formatMoney } from '@/lib/format';
import { introPrice, matchModels, orderModels, type ModelOrder } from '@/lib/modelList';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

interface ModelSheetProps {
  asOf: Date;
  catalog: Catalog;
  /** A month of the current workload on this model, on a given day. */
  monthlyCost: (model: Model, on?: Date) => number;
  onClose: () => void;
  /** After a replacement asked for with `swapInId`. */
  onSwapped?: () => void;
  /** One id when picking a single model, up to four when comparing. */
  onChange: (ids: string[]) => void;
  kind: 'compare' | 'single';
  onSetWatched?: (ids: readonly string[], watched: boolean) => void;
  selectedIds: readonly string[];
  /** Never offered for replacement, because they are what somebody asked to see. */
  keepIds?: readonly string[];
  /** Opens on "Replace which model?" for this one. */
  swapInId?: string;
  watchedIds?: readonly string[];
}

const ORDERS: readonly { id: ModelOrder; label: string }[] = [
  { id: 'cheapest', label: 'Cheapest for me' },
  { id: 'company', label: 'Company' },
  { id: 'newest', label: 'Newest' },
];

/** The one way to pick text models, for Estimate and for Compare. Mount it to open it. */
export function ModelSheet({
  asOf,
  catalog,
  keepIds = [],
  kind,
  monthlyCost,
  onChange,
  onClose,
  onSetWatched,
  onSwapped = onClose,
  selectedIds,
  swapInId,
  watchedIds = [],
}: ModelSheetProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const comparing = kind === 'compare';
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<ModelOrder>('cheapest');
  const [byCountry, setByCountry] = useState(false);
  const [countries, setCountries] = useState<string[]>([]);
  const [incomingId, setIncomingId] = useState(swapInId);
  const incoming = incomingId && !selectedIds.includes(incomingId) ? catalog.get(incomingId) : undefined;
  const selected = selectedIds.flatMap((id) => catalog.get(id) ?? []);
  const full = comparing && selectedIds.length >= MAX_COMPARISON_MODELS;

  const costs = useMemo(
    () => new Map(catalog.selectableModels.map((model) => [model.id, monthlyCost(model)])),
    [catalog, monthlyCost],
  );
  const costOf = (model: Model) => costs.get(model.id) ?? monthlyCost(model);
  const models = useMemo(
    () =>
      orderModels(
        catalog,
        matchModels(catalog, catalog.selectableModels, query).filter((model) =>
          catalog.inCountries(model, countries),
        ),
        order,
        (model) => costs.get(model.id) ?? 0,
      ),
    [catalog, costs, countries, order, query],
  );

  const press = (id: string) => {
    if (!comparing) {
      onChange([id]);
      onClose();
      return;
    }
    if (selectedIds.includes(id)) onChange(selectedIds.filter((item) => item !== id));
    else if (full) setIncomingId(id);
    else onChange([...selectedIds, id]);
  };

  if (incoming && full) {
    const replaceable = selected.filter((model) => !keepIds.includes(model.id));
    return (
      <Sheet
        closeLabel="Cancel"
        onClose={() => (swapInId ? onClose() : setIncomingId(undefined))}
        prices
        title="Replace which model?"
        visible
      >
        <ScrollView contentContainerStyle={styles.swap}>
          <Text style={ui.body}>
            You are comparing four, which is the most at once. {incoming.displayName} comes to{' '}
            {formatMoney(costOf(incoming))} a month.
          </Text>
          <Card flush>
            {replaceable.map((model, index) => (
              <Row
                accessibilityHint={`Puts ${incoming.displayName} in its place`}
                first={index === 0}
                key={model.id}
                leading={<Icon color={theme.accent} name="swap-horizontal" size={20} />}
                onPress={() => {
                  onChange(selectedIds.map((id) => (id === model.id ? incoming.id : id)));
                  setIncomingId(undefined);
                  if (swapInId) onSwapped();
                }}
                title={model.displayName}
                value={formatMoney(costOf(model))}
                valueNote="a month"
              />
            ))}
          </Card>
        </ScrollView>
      </Sheet>
    );
  }

  const allWatched = selectedIds.length > 0 && selectedIds.every((id) => watchedIds.includes(id));
  const top = (
    <View style={styles.top}>
      {selected.length > 0 && !query.trim() && (
        <View style={ui.section}>
          <LiveText
            announce={
              comparing ? `${selected.length} of ${MAX_COMPARISON_MODELS} models selected` : undefined
            }
            quiet
            style={ui.sectionTitle}
          >
            {comparing ? `Comparing ${selected.length} of ${MAX_COMPARISON_MODELS}` : 'Selected'}
          </LiveText>
          <Card flush>
            {selected.map((model, index) => (
              <Row
                accessibilityHint={comparing ? 'Takes this model out of the comparison' : 'Keeps this model'}
                accessibilityLabel={
                  comparing
                    ? `${model.displayName}, ${formatMoney(costOf(model))} a month, remove from comparison`
                    : `${model.displayName}, ${formatMoney(costOf(model))} a month, selected`
                }
                first={index === 0}
                key={model.id}
                leading={<Icon color={theme.accent} name="checkmark-circle" size={24} />}
                onPress={() => press(model.id)}
                title={model.displayName}
                trailing={
                  comparing ? (
                    <Icon color={theme.mutedText} name="remove-circle-outline" size={22} />
                  ) : undefined
                }
                value={formatMoney(costOf(model))}
                valueNote="a month"
              />
            ))}
          </Card>
          {comparing && (
            <View style={styles.pair}>
              {onSetWatched && (
                <Button
                  kind="plain"
                  label={allWatched ? 'Stop watching these' : 'Watch these'}
                  onPress={() => onSetWatched(selectedIds, !allWatched)}
                />
              )}
              <Button kind="plain" label="Clear all" onPress={() => onChange([])} />
            </View>
          )}
        </View>
      )}
      <SectionTitle
        note={
          full
            ? 'Tap one to swap it in. You pick which model it replaces.'
            : comparing
              ? 'Tap to add. Tap again to take it out.'
              : 'Costs are for the estimate you have open.'
        }
        title={
          query.trim()
            ? `${models.length} found`
            : order === 'cheapest'
              ? 'All models, cheapest first'
              : order === 'company'
                ? 'All models, by company'
                : 'All models, newest first'
        }
      />
    </View>
  );

  return (
    <Sheet
      onClose={onClose}
      prices
      size="tall"
      testID="model-sheet"
      title={comparing ? 'Compare models' : 'Choose a model'}
      visible
    >
      <View style={styles.controls}>
        <View style={styles.field}>
          <Icon color={theme.mutedText} name="search" size={18} />
          <TextInput
            accessibilityLabel="Search models"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder={`Search ${catalog.selectableModels.length} models`}
            placeholderTextColor={theme.mutedText}
            returnKeyType="search"
            style={styles.input}
            value={query}
          />
        </View>
        <ScrollView
          contentContainerStyle={styles.pills}
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
        >
          {ORDERS.map(({ id, label }) => (
            <Pill key={id} label={label} onPress={() => setOrder(id)} selected={order === id} />
          ))}
          <Pill
            label={countries.length > 0 ? `Country (${countries.length})` : 'Country'}
            onPress={() => setByCountry((current) => !current)}
            selected={byCountry || countries.length > 0}
          />
        </ScrollView>
        {byCountry && (
          <CountryFilter
            countries={catalog.countries()}
            label="Show models from these countries"
            onChange={setCountries}
            selected={countries}
          />
        )}
      </View>
      <FlatList
        contentContainerStyle={styles.list}
        data={models}
        initialNumToRender={12}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={(model) => model.id}
        ListEmptyComponent={<Text style={ui.body}>{emptyReason(query, countries)}</Text>}
        ListHeaderComponent={top}
        renderItem={({ index, item }) => (
          <ModelChoice
            asOf={asOf}
            catalog={catalog}
            comparing={comparing}
            cost={costOf(item)}
            first={index === 0}
            last={index === models.length - 1}
            laterCost={(on) => monthlyCost(item, on)}
            model={item}
            onPress={() => press(item.id)}
            selected={selectedIds.includes(item.id)}
            swaps={full}
          />
        )}
        style={ui.flex}
      />
    </Sheet>
  );
}

function ModelChoice({
  asOf,
  catalog,
  comparing,
  cost,
  first,
  last,
  laterCost,
  model,
  onPress,
  selected,
  swaps,
}: {
  asOf: Date;
  catalog: Catalog;
  comparing: boolean;
  cost: number;
  first: boolean;
  last: boolean;
  laterCost: (on: Date) => number;
  model: Model;
  onPress: () => void;
  selected: boolean;
  swaps: boolean;
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const stacked = useLargeText();
  const country = catalog.provider(model)?.country;
  const rates = modelRateDisplay(model, asOf);
  const intro = introPrice(model, asOf);
  const introLine = intro
    ? `Promo until ${intro.until}, then ${formatMoney(laterCost(intro.after))} a month`
    : null;
  return (
    <Pressable
      accessibilityHint={
        !comparing
          ? 'Uses this model for the estimate'
          : selected
            ? 'Takes this model out of the comparison'
            : swaps
              ? 'Asks which model it replaces'
              : 'Adds this model to the comparison'
      }
      accessibilityLabel={`${model.displayName}, ${catalog.providerName(model)}${country ? `, ${countryName(country)}` : ''}, ${formatMoney(cost)} a month, ${rates.accessibility}${introLine ? `, ${introLine}` : ''}${selected ? ', selected' : ''}`}
      accessibilityRole={comparing ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        first && styles.choiceFirst,
        last && styles.choiceLast,
        !first && styles.choiceLine,
        pressed && ui.rowPressed,
      ]}
    >
      <Icon
        color={selected ? theme.accent : theme.borderStrong}
        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
      />
      <View style={ui.flex}>
        <View style={stacked ? undefined : styles.choiceBody}>
          <View style={stacked ? undefined : ui.flex}>
            <Text style={ui.rowTitle}>{model.displayName}</Text>
            <Text style={ui.note}>
              {catalog.providerName(model)} · reads up to {formatContext(model.contextWindow)} tokens
            </Text>
          </View>
          <View style={stacked ? undefined : ui.rowValue}>
            <Text style={ui.rowNumber}>{formatMoney(cost)}</Text>
            <Text style={ui.unit}>a month</Text>
          </View>
        </View>
        <Text style={ui.unit}>
          {rates.input} in · {rates.output} out, per million
        </Text>
        {introLine && <Text style={styles.intro}>{introLine}</Text>}
      </View>
    </Pressable>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    controls: { gap: 10, paddingBottom: 10 },
    field: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      marginHorizontal: 16,
      minHeight: 48,
      paddingHorizontal: 12,
    },
    input: { color: theme.text, flex: 1, fontSize: 16, minHeight: 46, paddingVertical: 0 },
    pills: { gap: 8, paddingHorizontal: 16 },
    top: { gap: 16, paddingBottom: 8 },
    pair: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    list: { padding: 16, paddingBottom: 32, paddingTop: 4 },
    swap: { gap: 12, padding: 20, paddingTop: 4 },
    choice: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      flexDirection: 'row',
      gap: 12,
      minHeight: 64,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    choiceFirst: { borderTopLeftRadius: 16, borderTopRightRadius: 16, borderTopWidth: 1 },
    choiceLast: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16, borderBottomWidth: 1 },
    choiceLine: { borderTopWidth: 1 },
    choiceBody: { flexDirection: 'row', gap: 12 },
    intro: { color: theme.warning, fontSize: 13, lineHeight: 18 },
  });
}
