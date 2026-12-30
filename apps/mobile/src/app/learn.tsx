import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';

import { AppFooter } from '@/components/AppFooter';
import { TourTarget, useGuidedTour } from '@/components/GuidedTour';
import { LearnSection } from '@/components/LearnSection';
import { Screen } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { Button, ScreenHeader } from '@/components/ui';
import { helpDestinationHref } from '@/lib/routes';
import { useLaunchState } from '@/state/useLaunchState';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

/** `?help=<entry>` opens one answer. */
export default function LearnScreen() {
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { startTour } = useGuidedTour();
  const { catalogResult } = useLaunchState();
  const consumeHelp = useCallback(() => router.setParams({ help: undefined }), [router]);
  const { help } = useLocalSearchParams<{ help?: string | string[] }>();
  return (
    <Screen
      description="Help with PromptSpend and short lessons on what makes an AI bill go up or down."
      header={
        <ScreenHeader
          actions={
            <TourTarget id="global-tools" scrollRef={scrollRef}>
              <SearchButton />
            </TourTarget>
          }
          title="Learn"
        />
      }
      scrollRef={scrollRef}
      testID="learn-scroll-view"
      title="Learn LLM cost fundamentals — PromptSpend"
    >
      <Button icon="map-outline" label="Take the guided tour" onPress={startTour} />
      <LearnSection
        catalog={catalogResult?.catalog}
        initialHelpEntryId={Array.isArray(help) ? help[0] : help}
        onHelpEntryConsumed={consumeHelp}
        onNavigate={(destination) => router.navigate(helpDestinationHref(destination))}
        tourScrollRef={scrollRef}
      />
      <AppFooter />
    </Screen>
  );
}
