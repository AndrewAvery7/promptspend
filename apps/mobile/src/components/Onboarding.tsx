import { StyleSheet, Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/AppText';
import Icon, { type IconName } from '@/components/Icon';
import { LogoMark } from '@/components/Logo';
import { Button, Card, Row, useUiStyles } from '@/components/ui';
import { SCENARIO_PRESETS, type ScenarioPreset } from '@/state/useLaunchState';
import { useMobileTheme } from '@/theme/useMobileTheme';

export const EXAMPLES: Record<string, { icon: IconName; line: string; name: string; short: string }> = {
  support: {
    icon: 'headset-outline',
    line: 'Answers questions in a chat',
    name: 'Customer support',
    short: 'Customer support',
  },
  documents: {
    icon: 'document-text-outline',
    line: 'Reads long files, writes a summary',
    name: 'Document analysis',
    short: 'Documents',
  },
  coding: {
    icon: 'code-slash-outline',
    line: 'Reads code, writes code',
    name: 'Coding assistant',
    short: 'Coding',
  },
  content: {
    icon: 'create-outline',
    line: 'Turns a short brief into a draft',
    name: 'Content',
    short: 'Content',
  },
  classification: {
    icon: 'flash-outline',
    line: 'Many small, quick jobs',
    name: 'Sorting and tagging',
    short: 'Sorting and tagging',
  },
};

/** The first screen anybody sees: one question, and an estimate as soon as it is answered. */
export function Onboarding({
  onExample,
  onImages,
  onPaste,
  onSkip,
  visible,
}: {
  onExample: (preset: ScenarioPreset) => void;
  onImages: () => void;
  onPaste: () => void;
  onSkip: () => void;
  visible: boolean;
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  return (
    <Modal
      accessibilityLabel="Welcome to PromptSpend"
      animationType="none"
      onRequestClose={onSkip}
      visible={visible}
    >
      <SafeAreaView style={[ui.flex, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <LogoMark size={48} />
          <View style={styles.words}>
            <Text accessibilityRole="header" style={ui.screenTitle}>
              What are you building?
            </Text>
            <Text style={[ui.body, styles.lead]}>
              Pick the closest one. You’ll see a monthly cost right away and can change everything.
            </Text>
          </View>
          <Card flush>
            {SCENARIO_PRESETS.map((preset, index) => {
              const example = EXAMPLES[preset.id]!;
              return (
                <Row
                  accessibilityHint="Opens an estimate with this example filled in"
                  chevron
                  detail={example.line}
                  first={index === 0}
                  key={preset.id}
                  leading={<Icon color={theme.accent} name={example.icon} size={24} />}
                  onPress={() => onExample(preset)}
                  title={example.name}
                />
              );
            })}
          </Card>
          <View>
            <Button kind="plain" label="Paste my own prompt" onPress={onPaste} />
            <Button kind="plain" label="Images or video" onPress={onImages} />
            <Button kind="plain" label="Skip" onPress={onSkip} />
          </View>
          <Text style={[ui.note, styles.foot]}>
            Free. No account. Text you paste stays on this device. We count which screens are used; turn that
            off in Settings.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: {
    alignSelf: 'center',
    flexGrow: 1,
    gap: 20,
    maxWidth: 560,
    paddingBottom: 24,
    paddingHorizontal: 20,
    paddingTop: 32,
    width: '100%',
  },
  words: { gap: 6 },
  lead: { fontSize: 16, lineHeight: 23 },
  foot: { marginTop: 'auto' },
});
