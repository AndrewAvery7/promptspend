import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import Icon, { type IconName } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Card, IconButton, Pill, Row, SectionTitle, useUiStyles } from '@/components/ui';
import { effectivePricing, type Catalog, type Model } from '@promptspend/core';

import { HELP_ENTRIES, helpSearchText } from '@/lib/helpCenter';
import { ratesLine } from '@/lib/pricingDisplay';
import { APP_ROUTES, savedScenariosHref, settingsHref } from '@/lib/routes';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export type AppSection = 'estimate' | 'compare' | 'receipt' | 'learn' | 'data';

const TRY = ['cheapest', 'Claude', 'image', 'caching'] as const;
const MOST_MODELS = 12;
const MOST_OTHERS = 12;

interface SearchSheetProps {
  asOf: Date;
  catalog: Catalog;
  favoriteIds: readonly string[];
  onClose: () => void;
  onHelp: (id: string) => void;
  onHome: () => void;
  onReset: () => void;
  onSection: (section: AppSection) => void;
  onSelectModel: (id: string) => void;
  onToggleComparison: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onTour: () => void;
  selectedComparisonIds: readonly string[];
  visible: boolean;
}

interface Place {
  icon: IconName;
  id: string;
  label: string;
  run: () => void;
  terms?: string;
}

/** One place to find a model, a page or an answer. */
export function SearchSheet(props: SearchSheetProps) {
  // Mounted only while open, so it starts empty and costs nothing when closed.
  return props.visible ? <OpenSearch {...props} /> : null;
}

function OpenSearch({
  asOf,
  catalog,
  favoriteIds,
  onClose,
  onHelp,
  onHome,
  onReset,
  onSection,
  onSelectModel,
  onToggleComparison,
  onToggleFavorite,
  onTour,
  selectedComparisonIds,
}: SearchSheetProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [query, setQuery] = useState('');
  const typed = query.trim();
  const go = (run: () => void) => () => {
    run();
    onClose();
  };

  const places: Place[] = [
    { icon: 'home-outline', id: 'home', label: 'Go to Home', run: onHome, terms: 'saved watching' },
    { icon: 'calculator-outline', id: 'estimate', label: 'Go to Estimate', run: () => onSection('estimate') },
    { icon: 'podium-outline', id: 'compare', label: 'Go to Compare', run: () => onSection('compare') },
    {
      icon: 'image-outline',
      id: 'images',
      label: 'Go to Images',
      run: () => router.navigate(APP_ROUTES.images),
      terms: 'image picture photo generation cost',
    },
    {
      icon: 'videocam-outline',
      id: 'video',
      label: 'Go to Video',
      run: () => router.navigate(APP_ROUTES.video),
      terms: 'video clip generation cost',
    },
    {
      icon: 'receipt-outline',
      id: 'receipt',
      label: 'Go to PromptSpend It',
      run: () => onSection('receipt'),
      terms: 'receipt chat you already had conversation cost',
    },
    {
      icon: 'pricetag-outline',
      id: 'data',
      label: 'Go to Prices',
      run: () => onSection('data'),
      terms: 'price list every model watched source',
    },
    {
      icon: 'notifications-outline',
      id: 'alerts',
      label: 'Set up price alerts',
      run: () => router.navigate(settingsHref('alerts')),
      terms: 'email notification alert price change',
    },
    {
      icon: 'bookmark-outline',
      id: 'saved',
      label: 'Open saved estimates',
      run: () => router.navigate(savedScenariosHref()),
      terms: 'saved scenario rename delete',
    },
    {
      icon: 'settings-outline',
      id: 'settings',
      label: 'Open Settings',
      run: () => router.navigate(settingsHref()),
      terms: 'appearance dark color privacy statistics support contact version developers',
    },
    { icon: 'school-outline', id: 'learn', label: 'Go to Learn', run: () => onSection('learn') },
    { icon: 'map-outline', id: 'tour', label: 'Start the guided tour', run: onTour },
    {
      icon: 'refresh-outline',
      id: 'reset',
      label: 'Start this estimate over',
      run: onReset,
      terms: 'reset clear scenario',
    },
  ];
  const help: Place[] = HELP_ENTRIES.map((entry) => ({
    icon: 'help-circle-outline',
    id: `help-${entry.id}`,
    label: entry.question,
    run: () => onHelp(entry.id),
    terms: `help ${helpSearchText(entry)}`,
  }));

  const inUse = [...new Set([...selectedComparisonIds, ...favoriteIds])]
    .flatMap((id) => catalog.selectableModels.find((model) => model.id === id) ?? [])
    .slice(0, 4);
  const models = typed ? findModels(catalog, typed, asOf).slice(0, MOST_MODELS) : inUse;
  const others = typed
    ? [...places, ...help]
        .filter((place) => matchesCommandSearch(`${place.label} ${place.terms ?? ''}`, typed))
        .slice(0, MOST_OTHERS)
    : [];

  return (
    <Sheet
      closeLabel="Cancel"
      header={
        <View style={styles.searchRow}>
          <View style={styles.field}>
            <Icon color={theme.mutedText} name="search" size={18} />
            <TextInput
              accessibilityLabel="Search models, prices and help"
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              clearButtonMode="while-editing"
              onChangeText={setQuery}
              placeholder="Search models, prices and help"
              placeholderTextColor={theme.mutedText}
              returnKeyType="search"
              style={styles.input}
              value={query}
            />
          </View>
          <Pressable
            accessibilityLabel="Cancel search"
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [styles.cancel, pressed && ui.pressed]}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      }
      onClose={onClose}
      prices
      ownFocus
      size="tall"
      title="Search"
      visible
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        {!typed && (
          <View style={ui.section}>
            <SectionTitle title="Try" />
            <View style={styles.pills}>
              {TRY.map((word) => (
                <Pill
                  accessibilityLabel={`${word}, search for it`}
                  key={word}
                  label={word}
                  onPress={() => setQuery(word)}
                />
              ))}
            </View>
          </View>
        )}
        {models.length > 0 && (
          <Card flush title={typed ? 'Models' : 'Models you are using'}>
            {models.map((model, index) => {
              const watched = favoriteIds.includes(model.id);
              const compared = selectedComparisonIds.includes(model.id);
              return (
                <View key={model.id} style={[styles.model, index > 0 && ui.rowLine]}>
                  <Pressable
                    accessibilityHint="Opens Estimate with this model"
                    accessibilityRole="button"
                    onPress={go(() => onSelectModel(model.id))}
                    style={({ pressed }) => [styles.modelText, pressed && ui.pressed]}
                  >
                    <Text style={ui.rowTitle}>{model.displayName}</Text>
                    <Text style={ui.note}>
                      {catalog.providerName(model)} · {ratesLine(model, asOf)}
                    </Text>
                  </Pressable>
                  <IconButton
                    color={compared ? theme.accent : theme.mutedText}
                    icon={compared ? 'podium' : 'podium-outline'}
                    label={`${compared ? 'Remove' : 'Add'} ${model.displayName} ${compared ? 'from' : 'to'} comparison`}
                    onPress={go(() => onToggleComparison(model.id))}
                    size={21}
                  />
                  <IconButton
                    color={watched ? theme.accent : theme.mutedText}
                    icon={watched ? 'bookmark' : 'bookmark-outline'}
                    label={`${watched ? 'Stop watching' : 'Watch'} ${model.displayName}`}
                    onPress={() => onToggleFavorite(model.id)}
                    size={21}
                  />
                </View>
              );
            })}
          </Card>
        )}
        {others.length > 0 && (
          <Card flush title="Pages and help">
            {others.map((place, index) => (
              <Row
                chevron
                first={index === 0}
                key={place.id}
                leading={<Icon color={theme.accent} name={place.icon} size={20} />}
                onPress={go(place.run)}
                title={place.label}
              />
            ))}
          </Card>
        )}
        {typed && models.length + others.length === 0 ? (
          <Text style={ui.body}>Nothing found for “{typed}”. Try a model name, or a word like sharing.</Text>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

/** Models whose name or company matches; "cheapest" and the like list the lowest prices first. */
export function findModels(catalog: Catalog, query: string, asOf: Date): Model[] {
  const words = normalizeSearch(query).split(' ');
  const rest = words.filter(
    (word) => !/^(cheap|cheapest|cheaper|lowest|price|prices|model|models)$/.test(word),
  );
  const byPrice = rest.length < words.length;
  const found = catalog.selectableModels.filter(
    (model) =>
      rest.length === 0 ||
      matchesCommandSearch(`${model.displayName} ${catalog.providerName(model)} ${model.id}`, rest.join(' ')),
  );
  if (!byPrice) return found;
  const price = (model: Model) => {
    const { input, output } = effectivePricing(model.pricing, asOf);
    return input + output;
  };
  return found.filter((model) => price(model) > 0).sort((left, right) => price(left) - price(right));
}

const SEARCH_STOP_WORDS = new Set(['a', 'an', 'and', 'do', 'how', 'i', 'is', 'of', 'the', 'to', 'what']);

export function matchesCommandSearch(haystack: string, query: string): boolean {
  const normalizedQuery = normalizeSearch(query);
  if (!normalizedQuery) return true;
  const normalizedHaystack = normalizeSearch(haystack);
  if (normalizedHaystack.includes(normalizedQuery)) return true;
  const terms = normalizedQuery.split(' ').filter((term) => term.length > 1 && !SEARCH_STOP_WORDS.has(term));
  return terms.length > 0 && terms.every((term) => normalizedHaystack.includes(term));
}

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    searchRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    field: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      flex: 1,
      flexDirection: 'row',
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 12,
    },
    input: { color: theme.text, flex: 1, fontSize: 16, minHeight: 44, paddingVertical: 0 },
    cancel: { justifyContent: 'center', minHeight: 44 },
    cancelText: { color: theme.accent, fontSize: 16, fontWeight: '600', lineHeight: 22 },
    content: { gap: 20, padding: 16, paddingBottom: 32 },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    model: { alignItems: 'center', flexDirection: 'row', paddingRight: 6 },
    modelText: { flex: 1, justifyContent: 'center', minHeight: 60, paddingLeft: 16, paddingVertical: 8 },
  });
}
