import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { QualityNote } from '@/components/ComparisonResult';
import Icon from '@/components/Icon';
import { Card, Row, useUiStyles } from '@/components/ui';
import { MAX_COMPARISON_MODELS } from '@/lib/comparison';
import { formatMoney } from '@/lib/format';
import { APP_ROUTES, swapModelHref, waysToSaveHref } from '@/lib/routes';
import type { SavingsLever } from '@/lib/savingsPlaybook';
import { useLaunchState } from '@/state/useLaunchState';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** The two biggest savings from the list Estimate shows in full. */
const ON_HOME = 2;

export function WaysToPay({ levers, modelId }: { levers: readonly SavingsLever[]; modelId: string }) {
  const router = useRouter();
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  const { comparisonIds, setComparisonIds } = useLaunchState();
  const ways = levers.slice(0, ON_HOME);
  if (ways.length === 0) return null;

  const open = ({ proposedModelId }: SavingsLever) => {
    if (!proposedModelId) {
      router.navigate(waysToSaveHref());
      return;
    }
    const pair = [modelId, proposedModelId];
    const missing = pair.filter((id) => !comparisonIds.includes(id));
    const room = MAX_COMPARISON_MODELS - comparisonIds.length;
    if (missing.length <= room) {
      if (missing.length > 0) setComparisonIds([...comparisonIds, ...missing]);
      router.navigate(APP_ROUTES.compare);
    } else {
      // No room for both: Compare asks which one to replace. None goes without a word.
      if (room > 0) setComparisonIds([...comparisonIds, ...missing.slice(0, room)]);
      router.navigate(swapModelHref(...pair));
    }
  };

  return (
    <View style={ui.section}>
      <Card flush>
        {ways.map((way, index) => {
          const amount = `${formatMoney(way.monthlySavings)} a month less`;
          const title = way.proposedModelId
            ? `${amount} with ${way.title.replace(/^Switch to /, '')}`
            : `${amount}: ${way.title[0]!.toLowerCase()}${way.title.slice(1)}`;
          return (
            <Row
              accessibilityHint={way.proposedModelId ? 'Shows the two side by side' : 'Opens it in Estimate'}
              chevron
              detail={way.detail}
              first={index === 0}
              key={way.id}
              leading={<Icon color={theme.savings} name="trending-down-outline" size={24} />}
              onPress={() => open(way)}
              title={title}
            />
          );
        })}
      </Card>
      {ways.some((way) => way.proposedModelId) && <QualityNote />}
    </View>
  );
}
