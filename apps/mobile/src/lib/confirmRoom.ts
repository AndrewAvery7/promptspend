import { Alert } from 'react-native';

import { MAX_SAVED_SCENARIOS } from '@/lib/savedData';
import type { SavedScenario } from '@/state/useLaunchState';

/**
 * Asks before a save would push the oldest scenario out. Resolves to how to go
 * on: there was room, replace the oldest, or do not save.
 */
export function confirmRoom(
  scenarios: readonly SavedScenario[],
  onChooseWhatToRemove: () => void,
): Promise<'room' | 'replace' | 'stop'> {
  const oldest = scenarios[scenarios.length - 1];
  if (!oldest || scenarios.length < MAX_SAVED_SCENARIOS) return Promise.resolve('room');
  return new Promise((resolve) => {
    Alert.alert(
      `You have ${MAX_SAVED_SCENARIOS} saved scenarios`,
      `Saving this one will remove “${oldest.name}”.`,
      [
        {
          text: 'Choose what to remove',
          onPress: () => {
            resolve('stop');
            onChooseWhatToRemove();
          },
        },
        { text: 'Replace oldest', style: 'destructive', onPress: () => resolve('replace') },
        { text: 'Cancel', style: 'cancel', onPress: () => resolve('stop') },
      ],
      { cancelable: true, onDismiss: () => resolve('stop') },
    );
  });
}
