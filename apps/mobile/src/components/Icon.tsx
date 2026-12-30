import BaseIcon from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

export type IconName = ComponentProps<typeof BaseIcon>['name'];

/**
 * An Ionicons picture that screen readers skip.
 *
 * An icon is drawn as one letter of a picture font. TalkBack builds a button's
 * name from the words inside it, so without this it can read that letter out.
 */
export default function Icon(props: ComponentProps<typeof BaseIcon>) {
  return <BaseIcon accessibilityElementsHidden aria-hidden importantForAccessibility="no" {...props} />;
}
