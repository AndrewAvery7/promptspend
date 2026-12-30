import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  checkedPhrase,
  modelSlug,
  sourceName,
  specialtyInfo,
  specialtyNote,
  type Catalog,
  type Model,
} from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { LiveText } from '@/components/Live';
import { PriceHistoryBlock } from '@/components/PriceHistoryBlock';
import { Sheet } from '@/components/Sheet';
import { SpecialtyBadge } from '@/components/SpecialtyBadge';
import { Button, Card, Row, useUiStyles } from '@/components/ui';
import { toggleComparisonSelection } from '@/lib/comparison';
import { countryName } from '@/lib/countries';
import { formatContext, formatRateColumn as formatRate } from '@/lib/format';
import { introPrice } from '@/lib/modelList';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import { APP_ROUTES, swapModelHref } from '@/lib/routes';
import { useLaunchState } from '@/state/useLaunchState';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** The model whose page on the website has this name. */
export const modelForSlug = (catalog: Catalog, slug: string): Model | undefined =>
  catalog.models.find((model) => modelSlug(model.id) === slug);

/** One text model: its prices, where they come from and what they have done. Mount it to open it. */
export function ModelDetails({
  asOf,
  catalog,
  model,
  onClose,
}: {
  asOf: Date;
  catalog: Catalog;
  model: Model;
  onClose: () => void;
}) {
  const router = useRouter();
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  const { comparisonIds, favorites, setComparisonIds, setSelectedId, toggleFavorite } = useLaunchState();
  const [sourceError, setSourceError] = useState(false);
  const provider = catalog.provider(model);
  const rates = modelRateDisplay(model, asOf);
  const intro = introPrice(model, asOf);
  const special = specialtyInfo(model);
  const { provenance } = model;
  const sourceUrl = provenance.verifiedUrl ?? provider?.pricingUrl;
  const watching = favorites.includes(model.id);
  const comparing = comparisonIds.includes(model.id);
  const priceable = catalog.selectableModels.some(({ id }) => id === model.id);
  const able = [
    model.capabilities.reasoning ? 'reasoning' : null,
    model.capabilities.vision ? 'reads images' : 'text only',
  ]
    .filter(Boolean)
    .join(', ');

  const compare = () => {
    onClose();
    const next = toggleComparisonSelection(comparisonIds, model.id);
    if (!next.accepted) {
      router.navigate(swapModelHref(model.id));
      return;
    }
    setComparisonIds(next.selectedIds);
    router.navigate(APP_ROUTES.compare);
  };
  const openSource = () => {
    setSourceError(false);
    void WebBrowser.openBrowserAsync(sourceUrl!).catch(() => setSourceError(true));
  };

  return (
    <Sheet
      label={`${model.displayName} details`}
      onClose={onClose}
      prices
      size="tall"
      title={model.displayName}
      visible
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={ui.note}>
          {[
            catalog.providerName(model),
            provider?.country ? countryName(provider.country) : null,
            model.status === 'current' ? null : model.status,
            provenance.stale ? 'no longer listed' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Card flush>
          <Row first title="Input" value={rates.input} valueNote="a million tokens" />
          <Row title="Output" value={rates.output} valueNote="a million tokens" />
          {model.pricing.cachedInput !== undefined && (
            <Row
              title="Input read from cache"
              value={formatRate(model.pricing.cachedInput)}
              valueNote="a million tokens"
            />
          )}
          <Row
            detail={able}
            title="Reads at once"
            value={formatContext(model.contextWindow)}
            valueNote="tokens"
          />
        </Card>
        {intro && (
          <Text style={[ui.body, { color: theme.warning }]}>
            Intro price until {intro.until}, then {formatRate(model.pricing.input)} in and{' '}
            {formatRate(model.pricing.output)} out.
          </Text>
        )}
        {special && (
          <View style={styles.special}>
            <SpecialtyBadge model={model} />
            <Text style={ui.body}>
              {specialtyNote(model, catalog.twinOf(model))} {model.access ?? special.access}
            </Text>
          </View>
        )}
        {model.limitsNote && <Text style={ui.body}>{model.limitsNote}</Text>}

        {priceable && (
          <View style={styles.actions}>
            <Button
              kind="primary"
              label="Estimate with this model"
              onPress={() => {
                onClose();
                setSelectedId(model.id);
                router.navigate(APP_ROUTES.estimate);
              }}
            />
            {!comparing && <Button label="Add to comparison" onPress={compare} />}
          </View>
        )}
        <Button
          accessibilityState={{ selected: watching }}
          icon={watching ? 'bookmark' : 'bookmark-outline'}
          label={watching ? 'Stop watching this price' : 'Watch this price'}
          onPress={() => void toggleFavorite(model.id)}
        />

        <Card title="Where this price comes from">
          <Text style={ui.body}>
            {sourceName(provenance)}, {checkedPhrase(provenance)}.
          </Text>
          {provenance.reviewNote && (
            <Text style={[ui.body, { color: theme.warning }]}>{provenance.reviewNote}</Text>
          )}
          {sourceUrl && <Button label="Open published pricing source" onPress={openSource} web />}
          {sourceError && (
            <LiveText accessibilityRole="alert" style={[ui.body, { color: theme.warning }]}>
              The pricing source could not open. Please try again.
            </LiveText>
          )}
        </Card>
        <PriceHistoryBlock modelId={model.id} />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingBottom: 24, paddingHorizontal: 16 },
  special: { gap: 6 },
  actions: { gap: 8 },
});
