import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { cleanOldCsvExports } from '@/lib/csvExports';
import { MAX_SAVED_DATA_BYTES, mergeSummary, readSavedDataFile, savedDataFile } from '@/lib/savedData';
import { useLaunchState } from '@/state/useLaunchState';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** Export and import of what this device keeps, since nothing is kept anywhere else. */
export function SavedDataTransfer() {
  const { favorites, hydrated, importSavedData, persistenceBlocked, savedScenarios } = useLaunchState();
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  // Neither file sharing nor the file picker exists in the web preview.
  if (Platform.OS === 'web') return null;

  const nothingSaved = savedScenarios.length === 0 && favorites.length === 0;
  const run = async (action: () => Promise<string | null>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    try {
      setNotice(await action());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'That did not work. Please try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const exportFile = async () => {
    if (!(await Sharing.isAvailableAsync())) throw new Error('The system share menu is unavailable.');
    cleanOldCsvExports();
    const file = new File(Paths.cache, `promptspend-saved-${Date.now()}.json`);
    file.write(savedDataFile({ favorites, savedScenarios }));
    await Sharing.shareAsync(file.uri, {
      dialogTitle: 'Keep or send your PromptSpend saved data',
      mimeType: 'application/json',
      UTI: 'public.json',
    });
    return null;
  };

  const importFile = async () => {
    // Any type: phones label the same file differently depending on where it is kept.
    const picked = await File.pickFileAsync();
    if (picked.canceled) return null;
    if (picked.result.size > MAX_SAVED_DATA_BYTES) {
      throw new Error('This is not a PromptSpend saved-data file.');
    }
    const merge = await importSavedData(readSavedDataFile(await picked.result.text()));
    return merge ? mergeSummary(merge) : 'Nothing was changed. This device could not save the file.';
  };

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Your saved scenarios and watchlist</Text>
      <Text style={styles.body}>
        They are kept only on this device. Export a file to keep a copy or move to another phone, then import
        it there. Contains numbers and model names, never pasted text.
      </Text>
      <View style={styles.actions}>
        <TransferButton
          disabled={busy || !hydrated || persistenceBlocked || nothingSaved}
          label="Export"
          onPress={() => void run(exportFile)}
          styles={styles}
        />
        <TransferButton
          disabled={busy || !hydrated || persistenceBlocked}
          label="Import"
          onPress={() => void run(importFile)}
          styles={styles}
        />
      </View>
      {notice && (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {notice}
        </Text>
      )}
    </View>
  );
}

function TransferButton({
  disabled,
  label,
  onPress,
  styles,
}: {
  disabled: boolean;
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      accessibilityLabel={`${label} saved scenarios and watchlist`}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    section: { gap: 8 },
    title: { color: theme.text, fontSize: 14, fontWeight: '800', lineHeight: 20 },
    body: { color: theme.mutedText, fontSize: 13, lineHeight: 19 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    button: {
      alignItems: 'center',
      borderColor: theme.accent,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
      minWidth: 110,
      paddingHorizontal: 14,
    },
    buttonText: { color: theme.accent, fontSize: 14, fontWeight: '800' },
    pressed: { opacity: 0.68 },
    disabled: { opacity: 0.4 },
  });
}
