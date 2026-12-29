import { isValidElement, useEffect, useRef, type PropsWithChildren, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View, type TextProps, type ViewProps } from 'react-native';

import { AppText } from './AppText';

/**
 * Text a screen reader should say when it appears or changes: errors, counts,
 * saved and undo notices.
 *
 * `accessibilityLiveRegion` does that on Android and on the web. React Native's
 * iPhone code ignores it, so there the words are announced instead.
 */
interface LiveProps {
  /** What to say, when it differs from the words on screen. */
  announce?: string;
  /** Interrupts what is being read. For errors only. */
  urgent?: boolean;
  /** Says nothing when it first appears, only when it changes. For counts. */
  quiet?: boolean;
}

/** Long enough to stay behind the echo of a typed digit, and to say a burst of changes once. */
export const ANNOUNCE_AFTER_MS = 500;
export const TOTAL_AFTER_MS = 1000;

export function LiveText({ announce, quiet, urgent, ...props }: TextProps & LiveProps) {
  useAnnouncement(announce ?? spokenText(props.children), quiet);
  return <AppText accessibilityLiveRegion={urgent ? 'assertive' : 'polite'} {...props} />;
}

export function LiveView({ announce, quiet, urgent, ...props }: PropsWithChildren<ViewProps> & LiveProps) {
  useAnnouncement(announce ?? spokenText(props.children), quiet);
  return <View accessibilityLiveRegion={urgent ? 'assertive' : 'polite'} {...props} />;
}

/** The words inside a piece of screen, without its buttons. */
export function spokenText(node: ReactNode): string {
  return words(node).replace(/\s+/g, ' ').trim();
}

function words(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) {
    return node
      .map((child: ReactNode) => (isValidElement(child) ? `${words(child)} ` : words(child)))
      .join('');
  }
  if (!isValidElement<{ accessibilityRole?: string; children?: ReactNode }>(node)) return '';
  return node.props.accessibilityRole === 'button' ? '' : words(node.props.children);
}

function useAnnouncement(text: string, quiet = false) {
  const said = useRef(quiet ? text : '');
  useEffect(() => {
    if (Platform.OS !== 'ios' || said.current === text) return;
    const timer = setTimeout(() => {
      said.current = text;
      if (text) AccessibilityInfo.announceForAccessibility(text);
    }, ANNOUNCE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [text]);
}

/**
 * Says the new total once typing has stopped, on both phones. The total is not
 * a live region: every keystroke would be read out.
 */
export function useAnnounceTotal(text: string | null, active: boolean) {
  const said = useRef(text);
  useEffect(() => {
    if (!active || text === null || said.current === null) {
      said.current = text;
      return;
    }
    if (said.current === text) return;
    const timer = setTimeout(() => {
      said.current = text;
      AccessibilityInfo.announceForAccessibility(text);
    }, TOTAL_AFTER_MS);
    return () => clearTimeout(timer);
  }, [active, text]);
}
