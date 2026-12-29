import { useEffect, useEffectEvent, useRef } from 'react';
import { AppState } from 'react-native';

/** Prices older than this are checked again when someone comes back to the app. */
export const PRICE_RECHECK_MS = 60 * 60 * 1000;

/** Runs `callback` each time the app comes back to the front. */
export function useOnReturn(callback: () => void): void {
  const previous = useRef(AppState.currentState);
  const onReturn = useEffectEvent(callback);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      const returning = previous.current !== 'active' && next === 'active';
      previous.current = next;
      if (returning) onReturn();
    });
    return () => subscription.remove();
  }, []);
}
