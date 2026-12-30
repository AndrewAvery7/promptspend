import type { Ref } from 'react';
import {
  Platform,
  StyleSheet,
  Text as NativeText,
  type HostInstance,
  type TextProps,
  type TextStyle,
} from 'react-native';

export const FONT_FAMILIES = {
  body: 'IBM Plex Sans',
  display: 'Space Grotesk',
  numeric: 'JetBrains Mono',
} as const;

type FontRole = keyof typeof FONT_FAMILIES;

/**
 * The embedded file for a face and weight.
 *
 * Two files carry their weight in their family name ("IBM Plex Sans SemiBold",
 * "Space Grotesk Medium"). An iPhone looks only inside the family it is asked
 * for, so it never finds them and shows regular text instead: there they are
 * asked for by their own names. Android lists every file by weight in app.json.
 */
export function fontFace(role: FontRole, weight: number): Pick<TextStyle, 'fontFamily' | 'fontWeight'> {
  const ios = Platform.OS === 'ios';
  if (role === 'display') {
    if (weight >= 600) return { fontFamily: FONT_FAMILIES.display, fontWeight: '700' };
    return { fontFamily: ios ? 'SpaceGrotesk-Medium' : FONT_FAMILIES.display, fontWeight: '500' };
  }
  if (role === 'numeric')
    return { fontFamily: FONT_FAMILIES.numeric, fontWeight: weight >= 600 ? '700' : '400' };
  if (weight < 500) return { fontFamily: FONT_FAMILIES.body, fontWeight: '400' };
  return { fontFamily: ios ? 'IBMPlexSans-SemiBold' : FONT_FAMILIES.body, fontWeight: '600' };
}

/** Unscaled point sizes; native Dynamic Type scales these and line heights once. */
export const TYPE_ROLES = {
  caption: { fontSize: 12, lineHeight: 18 },
  label: { fontSize: 14, lineHeight: 20 },
  body: { fontSize: 16, lineHeight: 24 },
} as const;

/**
 * App-wide native text foundation.
 *
 * The fonts are embedded by the Expo config plugin, never downloaded at
 * runtime. Headers use the display face and tabular figures use the numeric
 * face while every other label inherits the body family. Font scaling remains
 * enabled and deliberately uncapped for Dynamic Type and Android font scaling.
 */
export function AppText({ accessibilityRole, style, ...props }: TextProps & { ref?: Ref<HostInstance> }) {
  const flattened = StyleSheet.flatten(style) as TextStyle | undefined;
  const isNumeric = flattened?.fontVariant?.includes('tabular-nums') ?? false;
  const fontFamily =
    flattened?.fontFamily ??
    (accessibilityRole === 'header'
      ? FONT_FAMILIES.display
      : isNumeric
        ? FONT_FAMILIES.numeric
        : FONT_FAMILIES.body);
  const role = (Object.keys(FONT_FAMILIES) as FontRole[]).find((key) => FONT_FAMILIES[key] === fontFamily);
  const weight = Number(flattened?.fontWeight ?? 400);
  const face = role
    ? fontFace(role, weight)
    : { fontFamily, fontWeight: weight >= 500 ? ('600' as const) : ('400' as const) };

  return (
    <NativeText accessibilityRole={accessibilityRole} allowFontScaling {...props} style={[style, face]} />
  );
}
