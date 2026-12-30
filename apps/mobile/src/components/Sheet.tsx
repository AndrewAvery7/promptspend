import { useEffect, useMemo, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  findNodeHandle,
  useWindowDimensions,
  type HostInstance,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AboveKeyboard } from '@/components/AboveKeyboard';
import { AppText as Text } from '@/components/AppText';
import { OldPricesBar } from '@/components/OldPrices';
import { useReducedMotion } from '@/lib/useReducedMotion';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** A drag this long, or this quick, closes the sheet. */
export const CLOSE_AFTER_DRAG = 90;
export const CLOSE_AFTER_SPEED = 0.8;

export function closesSheet(dy: number, vy: number): boolean {
  return dy > CLOSE_AFTER_DRAG || (dy > 12 && vy > CLOSE_AFTER_SPEED);
}

interface SheetProps {
  /** The word that closes it, at the top right. */
  closeLabel?: string;
  /** Replaces the title and closing word, for a search field. */
  header?: ReactNode;
  keyboardTestID?: string;
  onClose: () => void;
  /** Keeps the screen reader where the content puts it, for a focused field. */
  ownFocus?: boolean;
  /** `tall` always fills most of the screen; `fit` is as high as its content. */
  size?: 'fit' | 'tall';
  /** It shows prices or a bill, so it says so when they are old. */
  prices?: boolean;
  /** What the screen reader calls it, when that differs from the title. */
  label?: string;
  testID?: string;
  title: string;
  visible: boolean;
}

/**
 * Every sheet in the app: slides up, closes with a swipe down on its top edge,
 * the closing word, the space above it or the phone's Back, and stays still for
 * people who asked their phone for less motion.
 */
export function Sheet({
  children,
  closeLabel = 'Done',
  header,
  keyboardTestID,
  label,
  onClose,
  ownFocus = false,
  prices = false,
  size = 'fit',
  testID,
  title,
  visible,
}: PropsWithChildren<SheetProps>) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { height } = useWindowDimensions();
  const { top: clock } = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const body = useRef<HostInstance>(null);
  const [offset] = useState(() => new Animated.Value(0));
  const spoken = label ?? title;

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      offset.setValue(0);
      return;
    }
    offset.setValue(height);
    // Not the native driver: React would go on holding the off-screen start, and a redraw in
    // mid-slide (the keyboard coming up) left an iPad with a dimmed page and no sheet.
    const slide = Animated.timing(offset, { duration: 240, toValue: 0, useNativeDriver: false });
    slide.start();
    return () => slide.stop();
    // The height only sets where the slide starts: turning the phone must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset, reduced, visible]);

  useEffect(() => {
    if (!visible || ownFocus) return;
    const timer = setTimeout(() => {
      const node = findNodeHandle(body.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }, 280);
    return () => clearTimeout(timer);
  }, [ownFocus, visible]);

  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 4 && dy > Math.abs(dx),
        onPanResponderMove: (_, { dy }) => offset.setValue(Math.max(0, dy)),
        onPanResponderRelease: (_, { dy, vy }) => {
          if (closesSheet(dy, vy)) onClose();
          else Animated.spring(offset, { bounciness: 0, toValue: 0, useNativeDriver: false }).start();
        },
        onPanResponderTerminate: () => offset.setValue(0),
      }),
    [offset, onClose],
  );

  return (
    <Modal
      accessibilityLabel={spoken}
      animationType={reduced ? 'none' : 'fade'}
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      testID={testID}
      transparent
      visible={visible}
    >
      <AboveKeyboard testID={keyboardTestID}>
        {/* With the keyboard up a tall sheet fills what is left, so it has to stop below the clock. */}
        <View style={[styles.backdrop, { paddingTop: clock }]} testID="sheet-backdrop">
          {/* The closing word does the same for a screen reader, so this is hidden from it. */}
          <Pressable
            accessibilityElementsHidden
            accessible={false}
            importantForAccessibility="no"
            onPress={onClose}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              { maxHeight: height * 0.92 },
              size === 'tall' && { height: height * 0.92 },
              { transform: [{ translateY: offset }] },
            ]}
          >
            <View {...drag.panHandlers}>
              <View style={styles.grab} />
              {header ?? (
                <View style={styles.header}>
                  <Text accessibilityRole="header" ref={body} style={styles.title}>
                    {title}
                  </Text>
                  <Pressable
                    accessibilityLabel={`${closeLabel}, close ${spoken}`}
                    accessibilityRole="button"
                    onPress={onClose}
                    style={({ pressed }) => [styles.close, pressed && styles.pressed]}
                  >
                    <Text style={styles.closeText}>{closeLabel}</Text>
                  </Pressable>
                </View>
              )}
            </View>
            {prices && <OldPricesBar />}
            <SafeAreaView edges={['bottom']} style={size === 'tall' ? styles.fill : styles.shrink}>
              {children}
            </SafeAreaView>
          </Animated.View>
        </View>
      </AboveKeyboard>
    </Modal>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    backdrop: {
      alignItems: 'center',
      backgroundColor: 'rgba(0,0,0,0.48)',
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: theme.background,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      flexShrink: 1,
      maxWidth: 640,
      overflow: 'hidden',
      width: '100%',
    },
    grab: {
      alignSelf: 'center',
      backgroundColor: theme.borderStrong,
      borderRadius: 3,
      height: 5,
      marginBottom: 2,
      marginTop: 8,
      width: 36,
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      minHeight: 52,
      paddingHorizontal: 20,
    },
    title: { color: theme.text, flex: 1, fontSize: 20, fontWeight: '700', lineHeight: 26 },
    close: { justifyContent: 'center', minHeight: 48, minWidth: 48, paddingLeft: 8 },
    closeText: { color: theme.accent, fontSize: 16, fontWeight: '600', lineHeight: 22, textAlign: 'right' },
    fill: { flex: 1 },
    shrink: { flexShrink: 1 },
    pressed: { opacity: 0.6 },
  });
}
