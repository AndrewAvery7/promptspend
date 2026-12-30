import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { Sheet } from '@/components/Sheet';
import { QuietSwitch, useUiStyles } from '@/components/ui';
import type { AccentName, CanvasName, ThemeMode } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export function AppearanceSheet({ onClose, visible }: { onClose: () => void; visible: boolean }) {
  const ui = useUiStyles();
  const appearance = useMobileTheme();
  return (
    <Sheet onClose={onClose} title="Appearance" visible={visible}>
      <ScrollView contentContainerStyle={styles.content}>
        <Options<ThemeMode>
          label="Light or dark"
          onChange={appearance.setMode}
          options={[
            ['system', 'System'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ]}
          value={appearance.mode}
        />
        <Options<AccentName>
          label="Accent color"
          onChange={appearance.setAccent}
          options={[
            ['cobalt', 'Cobalt'],
            ['emerald', 'Emerald'],
            ['teal', 'Teal'],
            ['violet', 'Violet'],
          ]}
          value={appearance.accent}
        />
        <Options<CanvasName>
          label="Background"
          onChange={appearance.setCanvas}
          options={[
            ['cool', 'Cool gray'],
            ['warm', 'Warm cream'],
          ]}
          value={appearance.canvas}
        />
        <Text style={ui.note}>Your choice is stored only on this device.</Text>
      </ScrollView>
    </Sheet>
  );
}

function Options<T extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: T) => void;
  options: readonly (readonly [T, string])[];
  value: T;
}) {
  const ui = useUiStyles();
  return (
    <View style={ui.section}>
      <Text style={ui.sectionTitle}>{label}</Text>
      <QuietSwitch
        label={label}
        onChange={onChange}
        options={options.map(([id, name]) => ({ id, label: name }))}
        role="radio"
        value={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({ content: { gap: 20, padding: 20, paddingBottom: 32 } });
