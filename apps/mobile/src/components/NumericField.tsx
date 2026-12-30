import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from 'react-native';

import { AppText as Text, fontFace } from '@/components/AppText';
import { NumberKeyboardBar } from '@/components/NumberKeyboardBar';
import { useNumericDraftScopeActive } from '@/components/NumericDraftScope';
import { moveToField, registerField } from '@/lib/fieldOrder';
import { formatCount, groupSeparator } from '@/lib/format';
import {
  labeledMessage,
  parseNumericDraft,
  registerNumericDraft,
  type NumericDraftOptions,
} from '@/lib/numericDrafts';
import { useLargeText } from '@/components/ui';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { LiveText } from '@/components/Live';

interface NumericFieldProps {
  accessibilityHint: string;
  label: string;
  max: number;
  min?: number;
  /** A second, quieter line under the label. */
  note?: string;
  onChange: (value: number) => void;
  step?: number;
  suffix: string;
  value: number;
}

/**
 * How wide the box for a number has to be. Every digit of its font is 0.6 em.
 *
 * Worked out rather than left to the phone, and never allowed to grow beside a
 * label: a phone can give a growing box the whole row, which hides the label.
 */
export function digitsWidth(text: string, fontScale: number): number {
  return Math.max(56, Math.ceil(text.length * DIGIT_SIZE * 0.6 * fontScale) + 6);
}

const DIGIT_SIZE = 16;

/** Whole numbers are written as everywhere else in the app: 1,200, or 1.200 where that is the custom. */
const written = (value: number, step: number) => (step < 1 ? String(value) : formatCount(value));

/**
 * Typing in a number written with separators leaves them in odd places, such as
 * 1,2000 or 1,20. There they mean nothing, so they are passed over.
 */
const read = (text: string, options: NumericDraftOptions, separated: boolean) =>
  parseNumericDraft(separated ? text.split(groupSeparator()).join('') : text, options);

export function NumericField({
  accessibilityHint,
  label,
  max,
  min = 0,
  note,
  onChange,
  step = 1,
  suffix,
  value,
}: NumericFieldProps) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const largeText = useLargeText();
  const { fontScale } = useWindowDimensions();
  const [draft, setDraft] = useState(() => written(value, step));
  const [editing, setEditing] = useState(false);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const active = useNumericDraftScopeActive();
  const current = useRef({ label, max, min, step, value, active });
  const inputRef = useRef<TextInputInstance>(null);
  const barId = `number-bar-${useId()}`;
  const place = useRef({ input: () => inputRef.current, isActive: () => current.current.active });
  const draftRef = useRef(draft);
  const hasDraft = useRef(false);
  const separated = useRef(false);
  const lastEmittedValue = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (value !== current.current.value) {
      if (value !== lastEmittedValue.current) {
        // A preset, restore, or savings action changed this field externally.
        // Do not leave older focused text on top of the new calculated value.
        draftRef.current = written(value, step);
        hasDraft.current = false;
        separated.current = false;
        setDraft(draftRef.current);
        setValidationMessage(null);
      }
      lastEmittedValue.current = null;
    }
    current.current = { label, max, min, step, value, active };
  }, [active, label, max, min, step, value]);

  useEffect(
    () =>
      registerNumericDraft({
        isActive: () => current.current.active,
        validate: () => {
          if (!hasDraft.current) return null;
          const result = read(draftRef.current, current.current, separated.current);
          if (result.kind !== 'valid') return labeledMessage(current.current.label, result.message);
          if (result.value !== current.current.value) return 'Updating estimate; tap again in a moment.';
          draftRef.current = written(result.value, current.current.step);
          separated.current = false;
          setDraft(draftRef.current);
          setValidationMessage(result.message);
          return null;
        },
        reveal: (message) => {
          setValidationMessage(message);
          inputRef.current?.focus();
        },
        discard: () => {
          draftRef.current = written(current.current.value, current.current.step);
          hasDraft.current = false;
          separated.current = false;
          lastEmittedValue.current = null;
          setDraft(draftRef.current);
          setValidationMessage(null);
        },
      }),
    [],
  );

  useEffect(() => registerField(place.current), []);

  useEffect(() => {
    if (editing) return;
    const result = read(draftRef.current, { label, max, min, step }, separated.current);
    if (hasDraft.current && (result.kind !== 'valid' || result.value !== value)) return;
    draftRef.current = written(value, step);
    hasDraft.current = false;
    separated.current = false;
    setDraft(draftRef.current);
  }, [editing, label, max, min, step, value]);

  useEffect(() => {
    if (active) return;
    draftRef.current = written(current.current.value, current.current.step);
    hasDraft.current = false;
    separated.current = false;
    setDraft(draftRef.current);
    setEditing(false);
    setValidationMessage(null);
  }, [active]);

  const finishEditing = () => {
    const result = read(draftRef.current, { label, max, min, step }, separated.current);
    setValidationMessage(result.message);
    if (result.kind === 'valid') {
      draftRef.current = written(result.value, step);
      separated.current = false;
      setDraft(draftRef.current);
      lastEmittedValue.current = result.value;
      onChange(result.value);
    }
    setEditing(false);
  };

  const updateDraft = (text: string) => {
    // One key at a time is an edit of what was there; anything else is new text, read as it stands.
    const before = read(draftRef.current, { label, max, min, step }, separated.current);
    separated.current =
      step >= 1 &&
      text.includes(groupSeparator()) &&
      Math.abs(text.length - draftRef.current.length) === 1 &&
      (separated.current || (before.kind === 'valid' && draftRef.current === written(before.value, step)));
    draftRef.current = text;
    hasDraft.current = true;
    setDraft(text);
    const result = read(text, { label, max, min, step }, separated.current);
    // Incomplete decimal drafts remain editable. Actions still fail closed.
    setValidationMessage(result.kind === 'invalid' ? result.message : null);
    if (result.kind === 'valid') {
      lastEmittedValue.current = result.value;
      onChange(result.value);
    }
  };

  return (
    <View style={styles.field}>
      {/* A tap anywhere on the row starts typing; the box itself is what a screen reader finds. */}
      <Pressable
        accessible={false}
        onPress={() => inputRef.current?.focus()}
        style={[styles.row, largeText && styles.rowStacked]}
      >
        <View style={largeText ? undefined : styles.words}>
          <Text nativeID={`${label}-label`} style={styles.label}>
            {label}
          </Text>
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
        <View style={[styles.box, editing && styles.boxEditing]}>
          <TextInput
            ref={inputRef}
            accessibilityHint={accessibilityHint}
            accessibilityLabel={label}
            inputAccessoryViewID={Platform.OS === 'ios' ? barId : undefined}
            inputMode={step < 1 ? 'decimal' : 'numeric'}
            keyboardType={step < 1 ? 'decimal-pad' : 'number-pad'}
            onBlur={finishEditing}
            onChangeText={updateDraft}
            onFocus={() => {
              setEditing(true);
            }}
            onSubmitEditing={finishEditing}
            returnKeyType="done"
            selectTextOnFocus
            style={[styles.input, { width: digitsWidth(draft, fontScale) }, largeText && styles.inputAlone]}
            value={draft}
          />
          <Text style={styles.suffix}>{suffix}</Text>
        </View>
      </Pressable>
      <NumberKeyboardBar id={barId} onMove={(direction) => void moveToField(place.current, direction)} />
      {validationMessage ? <LiveText style={styles.validationMessage}>{validationMessage}</LiveText> : null}
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    field: { gap: 4 },
    row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52 },
    rowStacked: { alignItems: 'stretch', flexDirection: 'column', gap: 6, paddingVertical: 6 },
    words: { flex: 1, minWidth: 0, paddingVertical: 6 },
    label: { color: theme.text, fontSize: 16, lineHeight: 21 },
    note: { color: theme.mutedText, fontSize: 13, lineHeight: 17 },
    box: {
      alignItems: 'center',
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      justifyContent: 'flex-end',
      minHeight: 44,
      minWidth: 132,
      paddingHorizontal: 12,
    },
    boxEditing: { borderColor: theme.accent, borderWidth: 2, paddingHorizontal: 11 },
    input: {
      color: theme.text,
      flexShrink: 1,
      ...fontFace('numeric', 700),
      fontSize: DIGIT_SIZE,
      fontVariant: ['tabular-nums'],
      minHeight: 42,
      padding: 0,
      textAlign: 'right',
    },
    inputAlone: { flexGrow: 1 },
    suffix: { color: theme.mutedText, fontSize: 13, lineHeight: 18 },
    validationMessage: { color: theme.danger, fontSize: 13, lineHeight: 18 },
  });
}
