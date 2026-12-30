import { useMemo, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { useReducedMotion } from '@/lib/useReducedMotion';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

const WIDTH = 88;

/** Where a swipe comes to rest: open once it has gone half the button's width, or was a quick flick. */
export function restingPlace(start: number, dx: number, speed: number): number {
  if (speed < -0.4) return -WIDTH;
  if (speed > 0.4) return 0;
  return start + dx < -WIDTH / 2 ? -WIDTH : 0;
}

function swiper(offset: Animated.Value, reduced: boolean, onOpen: (open: boolean) => void) {
  let rest = 0;
  const settle = (to: number) => {
    rest = to;
    onOpen(to !== 0);
    Animated.timing(offset, { duration: reduced ? 0 : 160, toValue: to, useNativeDriver: true }).start();
  };
  return PanResponder.create({
    // Sideways only, so the page still scrolls under the same finger.
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 2,
    onPanResponderMove: (_, { dx }) => offset.setValue(Math.min(0, Math.max(-WIDTH, rest + dx))),
    onPanResponderRelease: (_, { dx, vx }) => settle(restingPlace(rest, dx, vx)),
    onPanResponderTerminate: () => settle(0),
  });
}

/**
 * Swipe left to uncover Delete, as in the phone's own lists. A shortcut only:
 * the same button is in the row's menu, for people who cannot swipe.
 */
export function SwipeToDelete({
  children,
  label,
  onDelete,
}: {
  children: ReactNode;
  label: string;
  onDelete: () => void;
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const reduced = useReducedMotion();
  const [offset] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const responder = useMemo(() => swiper(offset, reduced, setOpen), [offset, reduced]);

  return (
    <View style={styles.row}>
      <View
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        style={styles.under}
      >
        <Pressable
          accessibilityLabel={label}
          accessibilityRole="button"
          disabled={!open}
          onPress={onDelete}
          style={styles.button}
        >
          <Text style={styles.word}>Delete</Text>
        </Pressable>
      </View>
      <Animated.View
        style={[styles.over, { transform: [{ translateX: offset }] }]}
        {...responder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    row: { overflow: 'hidden' },
    under: { bottom: 0, position: 'absolute', right: 0, top: 0, width: WIDTH },
    button: { alignItems: 'center', backgroundColor: theme.danger, flex: 1, justifyContent: 'center' },
    word: { color: theme.surface, fontSize: 15, fontWeight: '600', lineHeight: 21 },
    over: { backgroundColor: theme.surface },
  });
}
