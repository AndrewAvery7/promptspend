import { useRouter } from 'expo-router';

import { SavedScenarioSheet } from '@/components/SavedScenarioSheet';
import { confirmRoom } from '@/lib/confirmRoom';
import { APP_ROUTES } from '@/lib/routes';
import { useLaunchState, type SavedScenario } from '@/state/useLaunchState';

/** Rename, duplicate, delete and open one saved estimate, from wherever it is shown. */
export function SavedScenarioManager({
  onChange,
  onChooseWhatToRemove,
  onDeleted,
  scenario,
}: {
  onChange: (scenario: SavedScenario | null) => void;
  onChooseWhatToRemove: () => void;
  onDeleted?: (scenario: SavedScenario) => void;
  scenario: SavedScenario | null;
}) {
  const router = useRouter();
  const launch = useLaunchState();
  return (
    <SavedScenarioSheet
      key={scenario?.id ?? 'none'}
      onClose={() => onChange(null)}
      onDelete={async (target) => {
        const deleted = await launch.deleteScenario(target.id);
        if (deleted) onDeleted?.(target);
        return deleted;
      }}
      onDuplicate={async (target) => {
        const room = await confirmRoom(launch.savedScenarios, () => {
          onChange(null);
          onChooseWhatToRemove();
        });
        if (room === 'stop') return true;
        const copy = await launch.duplicateScenario(target, { replaceOldest: room === 'replace' });
        // The copy opens in place of the original, ready to be renamed.
        if (copy) onChange(copy);
        return copy !== null;
      }}
      onOpen={(target) => {
        launch.restoreScenario(target);
        onChange(null);
        router.navigate(APP_ROUTES.estimate);
      }}
      onRename={async (target, name) => {
        const renamed = await launch.renameScenario(target.id, name);
        if (renamed) onChange({ ...target, name });
        return renamed;
      }}
      scenario={scenario}
    />
  );
}
