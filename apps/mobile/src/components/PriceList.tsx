import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { type Catalog, type Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { CountryFilter, countryName, emptyReason } from '@/components/CountryFilter';
import Icon from '@/components/Icon';
import { LiveText } from '@/components/Live';
import { useScreenWidth } from '@/components/Screen';
import { Button, Card, IconButton, Pill, useLargeText, useUiStyles } from '@/components/ui';
import { formatContext, formatRateColumn } from '@/lib/format';
import { introPrice, listPrice, matchModels, orderModels, type ModelOrder } from '@/lib/modelList';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

const ORDERS: readonly { id: ModelOrder; label: string }[] = [
  { id: 'cheapest', label: 'Lowest list price' },
  { id: 'company', label: 'Company' },
  { id: 'newest', label: 'Newest' },
];
const PAGE = 30;

/** Every text model and its price: watched ones first, then the rest in the order asked for. */
export function PriceList({
  asOf,
  catalog,
  onOpen,
  onToggleWatched,
  watchedIds,
}: {
  asOf: Date;
  catalog: Catalog;
  onOpen: (model: Model) => void;
  onToggleWatched: (id: string) => void;
  watchedIds: readonly string[];
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { margin, wide } = useScreenWidth();
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<ModelOrder>('cheapest');
  const [byCountry, setByCountry] = useState(false);
  const [countries, setCountries] = useState<string[]>([]);
  const [older, setOlder] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const again = () => setShown(PAGE);

  const models = useMemo(() => {
    const listed = catalog.models.filter(
      (model) =>
        !model.aliasOf &&
        catalog.inCountries(model, countries) &&
        (older || (model.status === 'current' && model.provenance.stale !== true)),
    );
    return orderModels(catalog, matchModels(catalog, listed, query), order, (model) =>
      listPrice(model, asOf),
    );
  }, [asOf, catalog, countries, older, order, query]);
  const filtering = query.trim() !== '' || countries.length > 0;
  const watched = filtering ? [] : watchedIds.flatMap((id) => catalog.get(id) ?? []);

  const row = (model: Model, index: number) => (
    <PriceRow
      asOf={asOf}
      catalog={catalog}
      first={index === 0}
      key={model.id}
      model={model}
      onOpen={() => onOpen(model)}
      onToggleWatched={() => onToggleWatched(model.id)}
      watching={watchedIds.includes(model.id)}
    />
  );

  return (
    <>
      <View style={styles.search}>
        <Icon color={theme.mutedText} name="search" size={18} />
        <TextInput
          accessibilityLabel="Search prices by model, company or country"
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          onChangeText={(value) => {
            setQuery(value);
            again();
          }}
          placeholder="Model, company or country"
          placeholderTextColor={theme.mutedText}
          returnKeyType="search"
          style={styles.input}
          value={query}
        />
      </View>
      <ScrollView
        contentContainerStyle={[styles.pills, { paddingHorizontal: margin }]}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        style={{ marginLeft: -margin, marginRight: wide ? 0 : -margin }}
      >
        {ORDERS.map(({ id, label }) => (
          <Pill
            key={id}
            label={label}
            onPress={() => {
              setOrder(id);
              again();
            }}
            selected={order === id}
          />
        ))}
        <Pill
          accessibilityState={{ expanded: byCountry, selected: countries.length > 0 }}
          label={countries.length > 0 ? countries.map(countryName).join(', ') : 'Country'}
          onPress={() => setByCountry((current) => !current)}
          selected={countries.length > 0}
        />
      </ScrollView>
      {byCountry && (
        <CountryFilter
          countries={catalog.countries()}
          label="Show models from these countries"
          onChange={(next) => {
            setCountries(next);
            again();
          }}
          selected={countries}
        />
      )}
      {watched.length > 0 && (
        <Card flush title="Watching">
          {watched.map(row)}
        </Card>
      )}
      <Card flush title={filtering ? 'Matching models' : 'All models'}>
        {models.slice(0, shown).map(row)}
        {models.length > shown && (
          <View style={ui.rowLine}>
            <Button
              accessibilityLabel={`Show ${Math.min(PAGE, models.length - shown)} more of ${models.length} models`}
              kind="plain"
              label={`Show ${Math.min(PAGE, models.length - shown)} more`}
              onPress={() => setShown((count) => count + PAGE)}
            />
          </View>
        )}
        {models.length === 0 && (
          <Text style={[ui.body, styles.empty]}>
            {emptyReason(query, countries)}
            {older ? '' : ' Turn on older models to look there too.'}
          </Text>
        )}
      </Card>
      {filtering && (
        <LiveText quiet style={ui.note}>
          {models.length} {models.length === 1 ? 'model' : 'models'} found
        </LiveText>
      )}
      <Card>
        <View style={styles.older}>
          <View style={ui.flex}>
            <Text style={ui.rowTitle}>Show older models</Text>
            <Text style={ui.note}>Ones being retired, and ones our sources no longer list.</Text>
          </View>
          <Switch
            accessibilityLabel="Show older models"
            ios_backgroundColor={theme.border}
            onValueChange={(value) => {
              setOlder(value);
              again();
            }}
            trackColor={{ false: theme.border, true: theme.accent }}
            value={older}
          />
        </View>
      </Card>
    </>
  );
}

function PriceRow({
  asOf,
  catalog,
  first,
  model,
  onOpen,
  onToggleWatched,
  watching,
}: {
  asOf: Date;
  catalog: Catalog;
  first: boolean;
  model: Model;
  onOpen: () => void;
  onToggleWatched: () => void;
  watching: boolean;
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const stacked = useLargeText();
  const rates = modelRateDisplay(model, asOf);
  const intro = introPrice(model, asOf);
  const promo =
    intro &&
    `Promo until ${intro.until}, then ${formatRateColumn(model.pricing.input)} / ${formatRateColumn(model.pricing.output)}`;
  const facts = [
    catalog.providerName(model),
    `reads up to ${formatContext(model.contextWindow)} tokens`,
    ...(model.status === 'current' ? [] : [model.status]),
    ...(model.provenance.stale ? ['no longer listed'] : []),
  ].join(' · ');
  const flagged = model.provenance.needsReview ? 'Our sources disagree on this price' : null;
  return (
    <View style={[styles.row, !first && ui.rowLine]}>
      <Pressable
        accessibilityHint="Opens its source and price history"
        accessibilityLabel={[model.displayName, facts, rates.accessibility, flagged]
          .filter(Boolean)
          .join(', ')}
        accessibilityRole="button"
        onPress={onOpen}
        style={({ pressed }) => [styles.main, pressed && ui.pressed]}
      >
        <View style={[styles.columns, stacked && styles.columnsStacked]}>
          <View style={stacked ? null : ui.flex}>
            <Text style={ui.rowTitle}>{model.displayName}</Text>
            <Text style={ui.note}>{facts}</Text>
          </View>
          <View style={stacked ? null : ui.rowValue}>
            <Text style={styles.price}>
              {rates.input} <Text style={ui.note}>in</Text>
            </Text>
            <Text style={styles.price}>
              {rates.output} <Text style={ui.note}>out</Text>
            </Text>
          </View>
        </View>
        {promo && <Text style={[ui.note, styles.caution]}>{promo}</Text>}
        {flagged && <Text style={[ui.note, styles.caution]}>{flagged}</Text>}
      </Pressable>
      <IconButton
        color={watching ? theme.accent : theme.mutedText}
        icon={watching ? 'bookmark' : 'bookmark-outline'}
        label={`${watching ? 'Stop watching' : 'Watch'} ${model.displayName}`}
        onPress={onToggleWatched}
        selected={watching}
        size={22}
      />
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    search: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 12,
    },
    input: { color: theme.text, flex: 1, fontSize: 16, minHeight: 46 },
    pills: { flexDirection: 'row', gap: 8 },
    older: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    empty: { padding: 16, textAlign: 'center' },
    row: { alignItems: 'center', flexDirection: 'row', paddingRight: 4 },
    main: { flex: 1, justifyContent: 'center', minHeight: 64, paddingLeft: 16, paddingVertical: 8 },
    columns: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    columnsStacked: { alignItems: 'flex-start', flexDirection: 'column', gap: 4 },
    caution: { color: theme.warning, fontWeight: '600' },
    price: {
      color: theme.text,
      fontSize: 14,
      fontVariant: ['tabular-nums'],
      fontWeight: '600',
      lineHeight: 20,
    },
  });
}
