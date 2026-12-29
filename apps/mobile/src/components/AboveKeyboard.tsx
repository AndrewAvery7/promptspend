import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, StyleSheet } from 'react-native';

/**
 * Keeps the field being typed in above the keyboard. Both phones draw the
 * keyboard over the app: Android stopped making room for it when apps began to
 * fill the whole screen.
 */
export function AboveKeyboard({ children, testID }: PropsWithChildren<{ testID?: string }>) {
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill} testID={testID}>
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
