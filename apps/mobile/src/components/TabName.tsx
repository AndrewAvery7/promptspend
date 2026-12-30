import type { ColorValue } from 'react-native';

import { AppText as Text, fontFace } from '@/components/AppText';

/** Five names share the bottom row: past this size "Estimate" and "Compare" are cut off. */
export const TAB_NAME_MAX_SCALE = 1.2;

export function TabName({ children, color }: { children: string; color: ColorValue }) {
  return (
    <Text
      maxFontSizeMultiplier={TAB_NAME_MAX_SCALE}
      numberOfLines={1}
      style={{ ...fontFace('body', 600), color, fontSize: 11, lineHeight: 14 }}
    >
      {children}
    </Text>
  );
}
