import { StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { useUiStyles } from '@/components/ui';
import { formatDay } from '@/lib/format';
import { useMobileTheme } from '@/theme/useMobileTheme';
import type { Freshness } from '@promptspend/core';

interface FreshnessChipProps {
  freshness: Freshness;
  pricesChangedOn?: string | null;
}

/** One quiet line: when the prices were last checked and last moved. */
export function FreshnessChip({ freshness, pricesChangedOn = null }: FreshnessChipProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const good = freshness.level === 'fresh';
  const checked = !freshness.checkedOn
    ? 'We can’t tell when prices were last checked'
    : freshness.ageDays === 0
      ? 'Prices checked today'
      : `Prices last checked ${formatDay(freshness.checkedOn)}`;
  return (
    <View style={styles.line}>
      <Icon
        color={good ? theme.savings : theme.warning}
        name={good ? 'checkmark-circle' : 'alert-circle'}
        size={16}
      />
      <Text style={[ui.note, styles.words]}>
        {checked}
        {pricesChangedOn ? ` · last change ${formatDay(pricesChangedOn)}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  words: { flexShrink: 1 },
});
