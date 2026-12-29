import Ionicons from '@expo/vector-icons/Ionicons';
import { InputAccessoryView, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { useMobileTheme } from '@/theme/useMobileTheme';

/**
 * The bar on top of the iPhone number keyboard, which has no Done key of its
 * own. Each field needs its own: React Native attaches a bar to the one field
 * that carries its ID.
 */
export function NumberKeyboardBar({ id, onMove }: { id: string; onMove: (step: -1 | 1) => void }) {
  const { theme } = useMobileTheme();
  if (Platform.OS !== 'ios') return null;
  const arrow = (step: -1 | 1) => (
    <Pressable
      accessibilityLabel={step < 0 ? 'Previous field' : 'Next field'}
      accessibilityRole="button"
      onPress={() => onMove(step)}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
    >
      <Ionicons color={theme.accent} name={step < 0 ? 'chevron-up' : 'chevron-down'} size={22} />
    </Pressable>
  );
  return (
    <InputAccessoryView backgroundColor={theme.surfaceRaised} nativeID={id}>
      <View style={[styles.bar, { borderColor: theme.border }]}>
        {arrow(-1)}
        {arrow(1)}
        <View style={styles.space} />
        <Pressable
          accessibilityHint="Closes the keyboard"
          accessibilityRole="button"
          onPress={() => Keyboard.dismiss()}
          style={({ pressed }) => [styles.done, pressed && styles.pressed]}
        >
          <Text maxFontSizeMultiplier={1.6} style={[styles.doneText, { color: theme.accent }]}>
            Done
          </Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', height: 44 },
  arrow: { alignItems: 'center', height: 44, justifyContent: 'center', width: 48 },
  space: { flex: 1 },
  done: { height: 44, justifyContent: 'center', paddingHorizontal: 16 },
  doneText: { fontSize: 17, fontWeight: '700', lineHeight: 22 },
  pressed: { opacity: 0.5 },
});
