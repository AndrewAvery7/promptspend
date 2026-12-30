import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { specialtyInfo, type Catalog, type ComparisonRow, type Model } from '@promptspend/core';

import { QualityNote } from '@/components/ComparisonResult';
import { Card, Row, SectionTitle, useUiStyles } from '@/components/ui';
import { MAX_COMPARISON_MODELS } from '@/lib/comparison';
import { formatMoney } from '@/lib/format';
import { APP_ROUTES } from '@/lib/routes';
import { useLaunchState } from '@/state/useLaunchState';
import type { PricedModel } from '@/state/useScenarioPricing';
import { useMobileTheme } from '@/theme/useMobileTheme';

interface WayToPay {
  model: Model;
  saving: number;
  title: string;
}

/**
 * The cheapest model from the same company, and the cheapest one being compared.
 * Both must cost less over the year as well, or an intro price would look like a saving.
 */
export function waysToPayLess(
  catalog: Catalog,
  model: Model,
  current: PricedModel,
  priceOf: (model: Model) => PricedModel,
  compared: readonly ComparisonRow[],
): WayToPay[] {
  const less = (scaled: PricedModel['scaled']) =>
    current.scaled.perMonth - scaled.perMonth >= 0.01 && scaled.perYear < current.scaled.perYear;
  const sibling = catalog.selectableModels
    .filter(
      (candidate) =>
        candidate.providerId === model.providerId &&
        candidate.id !== model.id &&
        specialtyInfo(candidate) === undefined,
    )
    .map((candidate) => priceOf(candidate))
    // One that warns, for example about too small a context, cannot do the same work.
    .filter(({ breakdown, scaled }) => less(scaled) && breakdown.warnings.length === 0)
    .sort((left, right) => left.scaled.perMonth - right.scaled.perMonth)[0];
  const cheapest = compared.find((row) => row.model.id !== model.id && less(row.scaled));
  const ways: WayToPay[] = [];
  if (sibling) {
    ways.push({
      model: sibling.model,
      saving: current.scaled.perMonth - sibling.scaled.perMonth,
      title: `Stay with ${catalog.providerName(model)}: ${sibling.model.displayName}`,
    });
  }
  if (cheapest && cheapest.model.id !== sibling?.model.id) {
    ways.push({
      model: cheapest.model,
      saving: current.scaled.perMonth - cheapest.scaled.perMonth,
      title: `Cheapest you compared: ${cheapest.model.displayName}`,
    });
  }
  return ways;
}

export function WaysToPay({
  catalog,
  compared,
  current,
  model,
  priceOf,
}: {
  catalog: Catalog;
  compared: readonly ComparisonRow[];
  current: PricedModel;
  model: Model;
  priceOf: (model: Model) => PricedModel;
}) {
  const router = useRouter();
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  const { comparisonIds, setComparisonIds } = useLaunchState();
  const ways = useMemo(
    () => waysToPayLess(catalog, model, current, priceOf, compared),
    [catalog, compared, current, model, priceOf],
  );
  if (ways.length === 0) return null;

  const compare = (id: string) => {
    if (!comparisonIds.includes(id) || !comparisonIds.includes(model.id)) {
      setComparisonIds([...new Set([model.id, id, ...comparisonIds])].slice(0, MAX_COMPARISON_MODELS));
    }
    router.navigate(APP_ROUTES.compare);
  };

  return (
    <View style={ui.section}>
      <SectionTitle title="Ways to pay less" />
      <Card flush>
        {ways.map((way, index) => (
          <Row
            accessibilityHint="Shows the two side by side"
            accessibilityLabel={`${way.title}, saves ${formatMoney(way.saving)} a month`}
            chevron
            first={index === 0}
            key={way.model.id}
            onPress={() => compare(way.model.id)}
            title={way.title}
            value={`−${formatMoney(way.saving)}`}
            valueColor={theme.savings}
            valueNote="a month"
          />
        ))}
      </Card>
      <QualityNote />
    </View>
  );
}
