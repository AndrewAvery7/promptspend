import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { LiveView } from '@/components/Live';
import { SavedScenarioManager } from '@/components/SavedScenarioManager';
import { confirmRoom } from '@/lib/confirmRoom';
import { priceScenario, pricingDate } from '@/state/useScenarioPricing';
import { workloadForModel } from '@/lib/promptInput';
import { suggestScenarioName } from '@/lib/scenarioName';
import { useLaunchState, type SavedScenario } from '@/state/useLaunchState';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

/** Saves the estimate on screen, and says so in a bar at the bottom instead of a pop-up. */
export function useSaveEstimate(model: Model | null, onChooseWhatToRemove: () => void) {
  const launch = useLaunchState();
  const [saved, setSaved] = useState<SavedScenario | null>(null);
  const [managed, setManaged] = useState<SavedScenario | null>(null);

  const save = async () => {
    if (!model) return;
    // The last save's message must not stand beside a save that fails.
    setSaved(null);
    const room = await confirmRoom(launch.savedScenarios, onChooseWhatToRemove);
    if (room === 'stop') return;
    const scenario = await launch.saveScenario(
      suggestScenarioName(launch.workload, model.displayName, launch.savedScenarios),
      { ...launch.workload, ...workloadForModel(model, launch.promptInputs, launch.workload) },
      {
        replaceOldest: room === 'replace',
        // Worked out again here: the figure on screen can be a moment behind the typing.
        savedMonthly: priceScenario(model, launch, pricingDate(launch.pricingDay), launch.promptInputs).scaled
          .perMonth,
      },
    );
    if (scenario) setSaved(scenario);
  };

  const bar = (
    <>
      {saved && (
        <NoticeBar
          action="Rename"
          actionLabel={`Rename ${saved.name}`}
          dismissLabel="Dismiss saved message"
          onAction={() => setManaged(saved)}
          onDismiss={() => setSaved(null)}
          text={`Saved as ${saved.name}`}
        />
      )}
      <SavedScenarioManager
        onChange={(scenario) => {
          setManaged(scenario);
          if (scenario && saved?.id === scenario.id) setSaved(scenario);
        }}
        onChooseWhatToRemove={onChooseWhatToRemove}
        onDeleted={() => setSaved(null)}
        scenario={managed}
      />
    </>
  );
  return { bar, save };
}

/** One line above the tabs: what just happened, and the one thing to do about it. */
export function NoticeBar({
  action,
  actionLabel,
  dismissLabel,
  onAction,
  onDismiss,
  text,
}: {
  action: string;
  actionLabel?: string;
  dismissLabel: string;
  onAction: () => void;
  onDismiss: () => void;
  text: string;
}) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <LiveView style={styles.bar}>
      <Text style={styles.text}>{text}</Text>
      <Pressable
        accessibilityLabel={actionLabel}
        accessibilityRole="button"
        onPress={onAction}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      >
        <Text style={styles.actionText}>{action}</Text>
      </Pressable>
      <Pressable
        accessibilityLabel={dismissLabel}
        accessibilityRole="button"
        onPress={onDismiss}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <View>
          <Icon color={theme.mutedText} name="close" size={20} />
        </View>
      </Pressable>
    </LiveView>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    bar: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderTopColor: theme.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 4,
      minHeight: 52,
      paddingLeft: 16,
      paddingRight: 4,
    },
    text: { color: theme.text, flex: 1, fontSize: 15, lineHeight: 21, paddingVertical: 8 },
    action: { alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: 12 },
    actionText: { color: theme.accent, fontSize: 15, fontWeight: '600', lineHeight: 21 },
    close: { alignItems: 'center', height: 48, justifyContent: 'center', width: 44 },
    pressed: { opacity: 0.6 },
  });
}
