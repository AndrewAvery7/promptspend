import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { LiveText, LiveView } from '@/components/Live';
import { Sheet } from '@/components/Sheet';
import { Button, Card, useUiStyles } from '@/components/ui';
import type { SavedScenario } from '@/state/useLaunchState';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

interface SavedScenarioSheetProps {
  onClose: () => void;
  onDelete: (scenario: SavedScenario) => boolean | Promise<boolean>;
  onDuplicate: (scenario: SavedScenario) => boolean | Promise<boolean>;
  onOpen: (scenario: SavedScenario) => void;
  onRename: (scenario: SavedScenario, name: string) => boolean | Promise<boolean>;
  scenario: SavedScenario | null;
}

export function SavedScenarioSheet({
  onClose,
  onDelete,
  onDuplicate,
  onOpen,
  onRename,
  scenario,
}: SavedScenarioSheetProps) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [name, setName] = useState(scenario?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const trimmedName = name.trim();

  const runAction = async (action: () => boolean | Promise<boolean>, closeAfter = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = await action();
      if (!saved)
        setError(
          'This change could not be saved. Please try again or close and review the storage notice on Home.',
        );
      else if (closeAfter) onClose();
    } catch {
      setError('This change could not be saved. Please try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (!scenario) return null;
  const unchanged = !trimmedName || trimmedName === scenario.name;

  const confirmDelete = () => {
    if (inFlight.current) return;
    Alert.alert(
      'Delete this estimate?',
      `“${scenario.name}” will be removed from this device. You can still undo it right after.`,
      [
        { style: 'cancel', text: 'Cancel' },
        {
          onPress: () => void runAction(() => onDelete(scenario), true),
          style: 'destructive',
          text: 'Delete',
        },
      ],
    );
  };

  return (
    <Sheet
      keyboardTestID="saved-scenario-keyboard"
      label={`${scenario.name} actions`}
      onClose={onClose}
      testID="saved-scenario-modal"
      title={scenario.name}
      visible
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        testID="saved-scenario-scroll"
      >
        {busy && (
          <LiveView style={styles.status}>
            <ActivityIndicator color={theme.accent} />
            <Text style={ui.note}>Saving change…</Text>
          </LiveView>
        )}
        {error && (
          <LiveText accessibilityRole="alert" style={styles.error}>
            {error}
          </LiveText>
        )}
        <Button
          disabled={busy}
          icon="open-outline"
          kind="primary"
          label="Open in Estimate"
          onPress={() => onOpen(scenario)}
        />
        <Card>
          <Text style={ui.rowTitle}>Name</Text>
          <TextInput
            accessibilityLabel="Saved scenario name"
            autoCapitalize="sentences"
            editable={!busy}
            maxLength={80}
            onChangeText={setName}
            placeholder="Name this estimate"
            placeholderTextColor={theme.mutedText}
            returnKeyType="done"
            selectTextOnFocus
            style={styles.input}
            value={name}
          />
          <Button
            accessibilityState={{ busy, disabled: busy || unchanged }}
            disabled={busy || unchanged}
            label="Save new name"
            onPress={() => void runAction(() => onRename(scenario, trimmedName))}
          />
        </Card>
        <Button
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          icon="copy-outline"
          label="Duplicate scenario"
          onPress={() => void runAction(() => onDuplicate(scenario))}
        />
        <Button
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          icon="trash-outline"
          kind="danger"
          label="Delete scenario"
          onPress={confirmDelete}
        />
        <Text style={ui.note}>
          Kept on this device, with counts and settings only. Pasted text is never saved.
        </Text>
      </ScrollView>
    </Sheet>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    content: { gap: 12, padding: 20, paddingTop: 4 },
    status: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    error: { color: theme.danger, fontSize: 14, lineHeight: 20 },
    input: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      color: theme.text,
      fontSize: 16,
      minHeight: 48,
      paddingHorizontal: 14,
    },
  });
}
