import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { APP_ROUTES } from '@/lib/routes';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export type PricingSection = 'text' | 'images' | 'video';

const SECTION_ROUTES = {
  text: APP_ROUTES.home,
  images: APP_ROUTES.images,
  video: APP_ROUTES.video,
} as const;

/**
 * Text · Images · Video, as on the website's header (`nav.sections` in
 * src/components/Header.tsx).
 *
 * Three equal segments that shrink with the screen, so it fits a 375-point
 * phone (335 points between the margins) without sideways scrolling, and the
 * labels wrap rather than overflow at large text sizes.
 */
export function SectionSwitcher({ current }: { current: PricingSection }) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();

  const segment = (id: PricingSection, label: string, hint: string) => {
    const active = current === id;
    return (
      <Pressable
        accessibilityHint={active ? undefined : hint}
        accessibilityLabel={`${label} prices`}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        key={id}
        onPress={() => {
          if (!active) router.navigate(SECTION_ROUTES[id]);
        }}
        style={({ pressed }) => [
          styles.segment,
          active && styles.active,
          pressed && !active && styles.pressed,
        ]}
        testID={`section-${id}`}
      >
        <Text numberOfLines={2} style={[styles.label, active && styles.activeLabel]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View accessibilityLabel="Pricing sections" accessibilityRole="tablist" style={styles.bar}>
      {segment('text', 'Text', 'Shows LLM text prices')}
      {segment('images', 'Images', 'Shows image-generation prices')}
      {segment('video', 'Video', 'Shows video-generation prices')}
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    bar: {
      alignSelf: 'stretch',
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 4,
      padding: 4,
    },
    segment: {
      alignItems: 'center',
      borderRadius: 9,
      flexBasis: 0,
      flexGrow: 1,
      flexShrink: 1,
      justifyContent: 'center',
      minHeight: 44,
      minWidth: 0,
      paddingHorizontal: 6,
      paddingVertical: 6,
    },
    active: { backgroundColor: theme.accent },
    pressed: { backgroundColor: theme.accentSoft },
    label: { color: theme.text, fontSize: 14, fontWeight: '700', lineHeight: 18, textAlign: 'center' },
    activeLabel: { color: theme.onAccent },
  });
}
