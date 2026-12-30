import * as Clipboard from 'expo-clipboard';
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { LiveText } from '@/components/Live';
import { NumericField } from '@/components/NumericField';
import { Button, useUiStyles } from '@/components/ui';
import { formatCount } from '@/lib/format';
import { clampPromptText, MAX_PASTE_CHARS, type PromptInputFieldState } from '@/lib/promptInput';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

interface PromptInputFieldProps {
  accessibilityHint: string;
  input: PromptInputFieldState;
  label: string;
  max: number;
  modelName: string;
  note?: string;
  numericValue: number;
  onNumericChange: (value: number) => void;
  onTextChange: (text: string) => void;
  /** Shows a box for the real text instead of a number. */
  pasting: boolean;
  placeholder: string;
  tokenEstimate: number;
  /** The number is a count with the model's own tokenizer, not an estimate. */
  tokensExact: boolean;
}

export function PromptInputField({
  accessibilityHint,
  input,
  label,
  max,
  modelName,
  note,
  numericValue,
  onNumericChange,
  onTextChange,
  pasting,
  placeholder,
  tokenEstimate,
  tokensExact,
}: PromptInputFieldProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [pasteFailed, setPasteFailed] = useState(false);
  const tokens = formatCount(tokenEstimate);

  if (!pasting) {
    return (
      <NumericField
        accessibilityHint={accessibilityHint}
        label={label}
        max={max}
        note={note}
        onChange={onNumericChange}
        suffix="tokens"
        value={numericValue}
      />
    );
  }

  const paste = async () => {
    setPasteFailed(false);
    try {
      const text = await Clipboard.getStringAsync();
      if (text) onTextChange(clampPromptText(text));
      else setPasteFailed(true);
    } catch {
      setPasteFailed(true);
    }
  };
  const counted = input.mode === 'text';
  const name = label.toLowerCase();

  return (
    <View style={styles.field}>
      <View style={styles.head}>
        <View style={ui.flex}>
          <Text style={styles.label}>{label}</Text>
          {note ? <Text style={ui.note}>{note}</Text> : null}
        </View>
        {counted ? (
          <Button
            accessibilityHint={`Removes the pasted ${name} from this device`}
            kind="plain"
            label="Clear text"
            onPress={() => onTextChange('')}
          />
        ) : (
          <Button
            accessibilityHint={`Puts the text you copied into ${name}`}
            icon="clipboard-outline"
            kind="plain"
            label="Paste"
            onPress={() => void paste()}
            style={styles.paste}
          />
        )}
      </View>
      <TextInput
        accessibilityHint={`${accessibilityHint}. The count updates while you type.`}
        accessibilityLabel={`${label} text`}
        allowFontScaling
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        importantForAutofill="no"
        maxLength={MAX_PASTE_CHARS}
        multiline
        onChangeText={(text) => onTextChange(clampPromptText(text))}
        placeholder={placeholder}
        placeholderTextColor={theme.mutedText}
        scrollEnabled
        smartInsertDelete={false}
        spellCheck={false}
        style={styles.box}
        textAlignVertical="top"
        textContentType="none"
        value={input.text}
      />
      {pasteFailed && (
        <LiveText style={styles.problem}>
          There was no text to paste. Copy it first, or type it in the box.
        </LiveText>
      )}
      <View style={styles.foot}>
        <Icon color={theme.mutedText} name="lock-closed-outline" size={14} />
        {counted ? (
          <LiveText
            accessibilityLabel={
              tokensExact
                ? `${tokens} tokens, exact, for ${modelName}`
                : `About ${tokens} tokens, estimated, for ${modelName}`
            }
            quiet
            style={[ui.note, ui.flex]}
          >
            {tokensExact ? `${tokens} tokens, counted exactly` : `About ${tokens} tokens`} · stays on this
            device
          </LiveText>
        ) : (
          <Text style={[ui.note, ui.flex]}>Using {tokens} tokens · text stays on this device</Text>
        )}
      </View>
      {input.text.length === MAX_PASTE_CHARS && (
        <LiveText style={styles.problem}>
          Only the first {formatCount(MAX_PASTE_CHARS)} characters fit.
        </LiveText>
      )}
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    field: { gap: 6, paddingVertical: 8 },
    head: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    label: { color: theme.text, fontSize: 16, lineHeight: 21 },
    paste: { backgroundColor: theme.accentSoft },
    box: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 10,
      borderWidth: 1,
      color: theme.text,
      fontSize: 16,
      height: 96,
      lineHeight: 22,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    foot: { alignItems: 'center', flexDirection: 'row', gap: 6 },
    problem: { color: theme.warning, fontSize: 13, lineHeight: 18 },
  });
}
