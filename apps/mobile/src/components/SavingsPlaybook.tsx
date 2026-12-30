import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { LiveText } from '@/components/Live';
import { Button, Card, Row, SectionTitle, useUiStyles } from '@/components/ui';
import { formatMoney, formatPercent } from '@/lib/format';
import type { SavingsLever } from '@/lib/savingsPlaybook';
import { useMobileTheme } from '@/theme/useMobileTheme';

interface SavingsPlaybookProps {
  levers: readonly SavingsLever[];
  onApply: (lever: SavingsLever) => void;
  /** Left out where there is room for the whole list. */
  onToggle?: () => void;
  open: boolean;
  /** The answer is pasted text, so its length cannot be changed from here. */
  outputPasted: boolean;
}

/** One line an idea. Tapping it says what it means and offers to try it. */
export function SavingsPlaybook({ levers, onApply, onToggle, open, outputPasted }: SavingsPlaybookProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const [openId, setOpenId] = useState<string | null>(null);
  if (levers.length === 0) return null;
  const count = `${levers.length} ${levers.length === 1 ? 'way' : 'ways'} to cut this cost`;
  const most = formatMoney(levers[0]!.monthlySavings);

  const list = levers.map((lever, index) => {
    const shown = openId === lever.id;
    const blocked = lever.kind === 'output' && outputPasted;
    const act = lever.kind === 'model' ? 'Use this model' : 'Try it';
    return (
      <View key={lever.id} style={(index > 0 || onToggle) && ui.rowLine}>
        <Row
          accessibilityHint={shown ? 'Hides what it means' : 'Shows what it means'}
          accessibilityLabel={`${lever.title}, saves ${formatMoney(lever.monthlySavings)} a month`}
          accessibilityState={{ expanded: shown }}
          first
          onPress={() => setOpenId(shown ? null : lever.id)}
          title={lever.title}
          trailing={<Icon color={theme.mutedText} name={shown ? 'chevron-up' : 'chevron-down'} size={18} />}
          value={`−${formatMoney(lever.monthlySavings)}`}
          valueColor={theme.savings}
        />
        {shown && (
          <View style={styles.more}>
            <Text style={ui.note}>
              {lever.detail} That is {formatPercent(lever.percentSavings)} less, or{' '}
              {formatMoney(lever.annualSavings)} a year.
            </Text>
            <Text style={ui.note}>{lever.caution}</Text>
            {blocked && (
              <LiveText accessibilityRole="alert" style={[ui.note, { color: theme.warning }]}>
                Your answer is pasted text. Switch to Type counts first to try this.
              </LiveText>
            )}
            <Button
              accessibilityHint="Changes the estimate. You can change it back."
              accessibilityLabel={`${act}: ${lever.title}`}
              disabled={blocked}
              kind="plain"
              label={act}
              onPress={() => onApply(lever)}
              style={styles.button}
            />
          </View>
        )}
      </View>
    );
  });

  if (!onToggle) {
    return (
      <View style={ui.section}>
        <SectionTitle
          action={<Text style={ui.note}>Each on its own, a month</Text>}
          title="Ways to cut this cost"
        />
        <Card flush>{list}</Card>
      </View>
    );
  }
  return (
    <Card flush>
      <Pressable
        accessibilityLabel={`${count}, up to ${most} a month`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => [ui.row, pressed && ui.rowPressed]}
        testID="savings-playbook"
      >
        <Icon color={theme.savings} name="trending-down-outline" size={22} />
        <View style={ui.flex}>
          <Text style={ui.rowTitle}>{count}</Text>
          <Text style={ui.note}>Up to {most} a month. Biggest saving first.</Text>
        </View>
        <Icon color={theme.mutedText} name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </Pressable>
      {open && list}
    </Card>
  );
}

const styles = StyleSheet.create({
  more: { gap: 4, paddingHorizontal: 16 },
  button: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
