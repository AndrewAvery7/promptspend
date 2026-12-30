import { useContext } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { LiveView } from '@/components/Live';
import { IconButton } from '@/components/ui';
import { oldPricesLine } from '@/lib/priceCheck';
import { OldPricesDay } from '@/state/oldPrices';
import { useMobileTheme } from '@/theme/useMobileTheme';

interface OldPricesProps {
  /** Image and video prices are downloaded on their own, so they have their own day. */
  day?: string | null;
  /** The page's own margin, so the words line up with it. */
  margin?: number;
  onRetry?: () => void;
  retrying?: boolean;
}

/** Stays above the page, never inside what scrolls, and cannot be dismissed. */
export function OldPricesBar(props: OldPricesProps) {
  const { theme } = useMobileTheme();
  const everyday = useContext(OldPricesDay);
  const day = props.day === undefined ? everyday : props.day;
  if (!day) return null;
  const bar = [styles.bar, { backgroundColor: theme.surface, paddingHorizontal: props.margin ?? 20 }];
  const words = (
    <>
      <Icon color={theme.warning} name="alert-circle" size={18} />
      <Text style={[styles.words, { color: theme.text }]}>{oldPricesLine(day)}</Text>
    </>
  );
  // A sheet repeats what the page under it has already said aloud.
  if (!props.onRetry) return <View style={bar}>{words}</View>;
  return (
    <LiveView style={bar} testID="old-prices">
      {words}
      <IconButton
        color={theme.accent}
        disabled={props.retrying}
        icon="refresh-outline"
        label="Check for newer prices"
        onPress={props.onRetry}
        size={20}
      />
    </LiveView>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 },
  words: { flex: 1, fontSize: 14, fontWeight: '600', lineHeight: 20, paddingVertical: 8 },
});
