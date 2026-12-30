import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';

import { APP_ROUTES } from '@/lib/routes';

/**
 * Sends the app to Home once the first drawing is on the screen.
 *
 * Going there selects Home in the tab bar, which changes its icon. React Native
 * 0.88 on Android can lose track of a view that changes before the phone has
 * finished creating it, and then blanks the whole app at the next change of tab
 * (react-native pull request 60019, in 0.89). Android finishes creating views
 * before it runs a frame's callbacks, so two frames are enough.
 */
export default function IndexRedirect() {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setDrawn(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return drawn ? <Redirect href={APP_ROUTES.home} /> : null;
}
