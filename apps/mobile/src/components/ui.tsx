import { useMemo, type PropsWithChildren, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText as Text } from '@/components/AppText';
import Icon, { type IconName } from '@/components/Icon';
import { STACK_FROM_FONT_SCALE, type MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** The pieces every screen is built from, so they look and measure the same. */

export function useUiStyles() {
  const { theme } = useMobileTheme();
  return useMemo(() => createStyles(theme), [theme]);
}

/** Text large enough that side-by-side figures need a line each. */
export function useLargeText(): boolean {
  return useWindowDimensions().fontScale >= STACK_FROM_FONT_SCALE;
}

export function IconButton({
  color,
  icon,
  label,
  selected,
  size = 24,
  ...props
}: Omit<PressableProps, 'children' | 'style'> & {
  color?: string;
  icon: IconName;
  label: string;
  selected?: boolean;
  size?: number;
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      {...props}
      style={({ pressed }) => [ui.iconButton, pressed && ui.pressed]}
    >
      <Icon color={color ?? theme.text} name={icon} size={size} />
    </Pressable>
  );
}

export function ScreenHeader({
  actions,
  center,
  onBack,
  title,
}: {
  actions?: ReactNode;
  /** Sits between the title and the actions on a wide screen, always in the same place. */
  center?: ReactNode;
  onBack?: () => void;
  title: ReactNode;
}) {
  const ui = useUiStyles();
  return (
    <View style={ui.screenHeader}>
      {onBack && (
        <View style={ui.backButton}>
          <IconButton icon="chevron-back" label="Back" onPress={onBack} size={26} />
        </View>
      )}
      <View style={ui.flex}>
        {typeof title === 'string' ? (
          <Text accessibilityRole="header" style={ui.screenTitle}>
            {title}
          </Text>
        ) : (
          title
        )}
      </View>
      {center}
      {actions && <View style={[ui.headerActions, center ? ui.headerActionsWide : null]}>{actions}</View>}
    </View>
  );
}

/** `primary` is the one solid button on a screen; everything else is an outline or words. */
export function Button({
  icon,
  kind = 'outline',
  label,
  style,
  web = false,
  ...props
}: Omit<PressableProps, 'children' | 'style'> & {
  icon?: IconName;
  kind?: 'danger' | 'outline' | 'plain' | 'primary';
  label: string;
  style?: StyleProp<ViewStyle>;
  /** Opens a page outside the app. */
  web?: boolean;
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const ink = kind === 'primary' ? theme.onAccent : kind === 'danger' ? theme.danger : theme.accent;
  return (
    <Pressable
      // Said outright, or some screen readers read the icon's own character first.
      accessibilityLabel={label}
      accessibilityRole={web ? 'link' : 'button'}
      accessibilityState={props.disabled ? { disabled: true } : undefined}
      {...props}
      style={({ pressed }) => [
        ui.button,
        kind === 'primary' && ui.buttonPrimary,
        (kind === 'outline' || kind === 'danger') && ui.buttonOutline,
        pressed && ui.pressed,
        props.disabled && ui.disabled,
        style,
      ]}
    >
      {icon && <Icon color={ink} name={icon} size={19} />}
      <Text style={[ui.buttonText, { color: ink }]}>{label}</Text>
      {web && <Icon color={ink} name="open-outline" size={16} />}
    </Pressable>
  );
}

/** A white card, with an optional heading above it. */
export function Card({
  action,
  children,
  flush = false,
  note,
  style,
  title,
}: PropsWithChildren<{
  action?: ReactNode;
  /** Rows run to the card's edges and bring their own padding. */
  flush?: boolean;
  note?: string;
  style?: StyleProp<ViewStyle>;
  title?: string;
}>) {
  const ui = useUiStyles();
  const card = <View style={[ui.card, flush ? ui.cardFlush : ui.cardPadded, style]}>{children}</View>;
  if (!title) return card;
  return (
    <View style={ui.section}>
      <SectionTitle action={action} note={note} title={title} />
      {card}
    </View>
  );
}

export function SectionTitle({ action, note, title }: { action?: ReactNode; note?: string; title: string }) {
  const ui = useUiStyles();
  return (
    <View style={ui.sectionHead}>
      <View style={ui.flex}>
        <Text accessibilityRole="header" style={ui.sectionTitle}>
          {title}
        </Text>
        {note && <Text style={ui.note}>{note}</Text>}
      </View>
      {action}
    </View>
  );
}

/** One line in a card. Pressable when it has somewhere to go. */
export function Row({
  children,
  chevron = false,
  detail,
  first = false,
  leading,
  title,
  trailing,
  value,
  valueColor,
  valueIsName = false,
  valueNote,
  web = false,
  ...props
}: Omit<PressableProps, 'children' | 'style'> & {
  children?: ReactNode;
  chevron?: boolean;
  detail?: string;
  /** Leaves out the line above it. */
  first?: boolean;
  leading?: ReactNode;
  title: string;
  trailing?: ReactNode;
  value?: string;
  valueColor?: string;
  /** The value is words, not a figure. */
  valueIsName?: boolean;
  valueNote?: string;
  /** Opens a page outside the app. An arrow typed as text turns into an emoji on iPhone. */
  web?: boolean;
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const stacked = useLargeText();
  const content = (
    <>
      {leading}
      <View style={[ui.flex, stacked ? null : ui.rowBody]}>
        <View style={stacked ? null : ui.flex}>
          <Text style={ui.rowTitle}>{title}</Text>
          {detail ? <Text style={ui.note}>{detail}</Text> : null}
          {children}
        </View>
        {value !== undefined && (
          <View style={stacked ? null : ui.rowValue}>
            <Text
              style={[
                valueIsName ? ui.rowTitle : ui.rowNumber,
                stacked ? null : ui.toRight,
                valueColor ? { color: valueColor } : null,
              ]}
            >
              {value}
            </Text>
            {valueNote ? <Text style={ui.unit}>{valueNote}</Text> : null}
          </View>
        )}
      </View>
      {trailing}
      {chevron && <Icon color={theme.mutedText} name="chevron-forward" size={18} />}
      {web && <Icon color={theme.mutedText} name="open-outline" size={18} />}
    </>
  );
  const box = [ui.row, !first && ui.rowLine];
  if (!props.onPress) {
    return (
      <View accessible={!trailing} style={box}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={web ? 'link' : 'button'}
      {...props}
      style={({ pressed }) => [...box, pressed && ui.rowPressed]}
    >
      {content}
    </Pressable>
  );
}

/** Text | Images | Video and the like: a quiet switch that leaves the solid color for the main button. */
export function QuietSwitch<T extends string>({
  label,
  onChange,
  options,
  role = 'tab',
  value,
}: {
  label: string;
  onChange: (value: T) => void;
  options: readonly { hint?: string; id: T; label: string; name?: string; testID?: string }[];
  role?: 'radio' | 'tab';
  value: T;
}) {
  const ui = useUiStyles();
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'}
      style={ui.switchTrack}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Pressable
            accessibilityHint={active ? undefined : option.hint}
            accessibilityLabel={option.name ?? option.label}
            accessibilityRole={role}
            accessibilityState={role === 'tab' ? { selected: active } : { checked: active }}
            aria-checked={role === 'radio' ? active : undefined}
            hitSlop={{ bottom: 4, top: 4 }}
            key={option.id}
            onPress={() => {
              if (!active) onChange(option.id);
            }}
            style={({ pressed }) => [
              ui.switchSegment,
              active && ui.switchActive,
              pressed && !active && ui.pressed,
            ]}
            testID={option.testID}
          >
            <Text numberOfLines={2} style={[ui.switchText, active && ui.switchTextActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A small round choice, for sort orders and examples. */
export function Pill({
  icon,
  label,
  selected,
  ...props
}: Omit<PressableProps, 'children' | 'style'> & { icon?: IconName; label: string; selected?: boolean }) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      {...props}
      style={({ pressed }) => [ui.pill, selected && ui.pillSelected, pressed && ui.pressed]}
    >
      {icon && <Icon color={theme.accent} name={icon} size={18} />}
      <Text style={[ui.pillText, selected && ui.pillTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    pressed: { opacity: 0.6 },
    disabled: { opacity: 0.45 },
    iconButton: { alignItems: 'center', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
    screenHeader: { alignItems: 'center', flexDirection: 'row', minHeight: 56 },
    screenTitle: { color: theme.text, fontSize: 28, fontWeight: '700', lineHeight: 34 },
    backButton: { marginLeft: -14 },
    headerActions: { flexDirection: 'row', marginRight: -10 },
    headerActionsWide: { flex: 1, justifyContent: 'flex-end' },
    button: {
      alignItems: 'center',
      borderRadius: 12,
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    buttonPrimary: { backgroundColor: theme.accent },
    buttonOutline: { borderColor: theme.borderStrong, borderWidth: 1 },
    buttonText: { flexShrink: 1, fontSize: 16, fontWeight: '600', lineHeight: 22, textAlign: 'center' },
    section: { gap: 8 },
    sectionHead: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    sectionTitle: { color: theme.text, fontSize: 17, fontWeight: '700', lineHeight: 24 },
    card: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 16,
      borderWidth: 1,
    },
    cardFlush: { overflow: 'hidden' },
    cardPadded: { gap: 12, padding: 16 },
    // A tablet's full width is too long a line to read.
    note: { color: theme.mutedText, fontSize: 13, lineHeight: 18, maxWidth: 680 },
    unit: { color: theme.mutedText, fontSize: 12, lineHeight: 16 },
    body: { color: theme.mutedText, fontSize: 15, lineHeight: 22, maxWidth: 680 },
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    rowLine: { borderTopColor: theme.border, borderTopWidth: 1 },
    rowPressed: { backgroundColor: theme.surfaceRaised },
    rowBody: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    rowTitle: { color: theme.text, fontSize: 16, fontWeight: '600', lineHeight: 22 },
    rowValue: { alignItems: 'flex-end', flexShrink: 1, maxWidth: '76%' },
    toRight: { textAlign: 'right' },
    rowNumber: {
      color: theme.text,
      fontSize: 16,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      lineHeight: 22,
    },
    switchTrack: {
      alignSelf: 'stretch',
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: 'row',
      padding: 3,
    },
    switchSegment: {
      alignItems: 'center',
      borderColor: 'transparent',
      borderRadius: 9,
      borderWidth: 1,
      flexBasis: 0,
      flexGrow: 1,
      flexShrink: 1,
      justifyContent: 'center',
      // 38 to look at and 46 to touch: the track around it answers too.
      minHeight: 38,
      minWidth: 0,
      paddingHorizontal: 6,
      paddingVertical: 4,
    },
    switchActive: { backgroundColor: theme.surface, borderColor: theme.borderStrong },
    switchText: {
      color: theme.mutedText,
      fontSize: 14,
      fontWeight: '600',
      lineHeight: 19,
      textAlign: 'center',
    },
    switchTextActive: { color: theme.text },
    pill: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 22,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 14,
    },
    pillSelected: { backgroundColor: theme.accentSoft, borderColor: theme.accent },
    pillText: { color: theme.text, fontSize: 14, fontWeight: '600', lineHeight: 19 },
    pillTextSelected: { color: theme.accent },
  });
}
