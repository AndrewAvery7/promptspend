import { useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useRef } from 'react';
import { Alert } from 'react-native';

import { clampPromptText, promptFieldTokens } from '@/lib/promptInput';
import { takeSharedText } from '@/lib/sharedText';
import { useOnReturn } from '@/lib/useOnReturn';
import { useLaunchState } from '@/state/useLaunchState';

/** Puts text shared from another app into the User message box of Estimate, ready to be priced. */
export function SharedText() {
  const router = useRouter();
  const launch = useLaunchState();
  const { catalogResult, hydrated, onboardingComplete, promptInputs, selectedId } = launch;
  const waiting = useRef<string | null>(null);
  // The welcome screen comes first on a new phone; the text waits for it.
  const ready = hydrated && onboardingComplete;

  const place = () => {
    waiting.current = takeSharedText() ?? waiting.current;
    const text = waiting.current;
    if (!ready || !text) return;
    waiting.current = null;
    const fill = () => {
      const user = { mode: 'text' as const, text: clampPromptText(text) };
      launch.setPromptInputs((current) => ({ ...current, user }));
      const model = catalogResult?.catalog.get(selectedId);
      if (model) {
        const userTokens = promptFieldTokens(user, 0, model);
        launch.setWorkload((current) => ({ ...current, userTokens }));
      }
      router.navigate('/estimate?paste=1');
    };
    if (!promptInputs.user.text) return fill();
    Alert.alert('Replace the text in User message?', 'The text you shared would take its place.', [
      { text: 'Keep mine', style: 'cancel' },
      { text: 'Replace', onPress: fill },
    ]);
  };
  const placeOnOpening = useEffectEvent(place);
  useEffect(() => placeOnOpening(), [ready]);
  useOnReturn(place);
  return null;
}
