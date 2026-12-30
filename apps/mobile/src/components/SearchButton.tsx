import { useRouter } from 'expo-router';
import { useState } from 'react';

import { useGuidedTour } from '@/components/GuidedTour';
import { SearchSheet } from '@/components/SearchSheet';
import { IconButton } from '@/components/ui';
import { toggleComparisonSelection } from '@/lib/comparison';
import { APP_ROUTES, helpHref, swapModelHref } from '@/lib/routes';
import { useLaunchState } from '@/state/useLaunchState';
import { pricingDate } from '@/state/useScenarioPricing';

/** The magnifying glass at the top of a screen, and everything it opens. */
export function SearchButton() {
  const router = useRouter();
  const launch = useLaunchState();
  const { startTour } = useGuidedTour();
  const [open, setOpen] = useState(false);
  const catalog = launch.catalogResult?.catalog;
  if (!catalog) return null;
  return (
    <>
      <IconButton icon="search" label="Search" onPress={() => setOpen(true)} />
      <SearchSheet
        asOf={pricingDate(launch.pricingDay)}
        catalog={catalog}
        favoriteIds={launch.favorites}
        onClose={() => setOpen(false)}
        onHelp={(id) => router.navigate(helpHref(id))}
        onHome={() => router.navigate(APP_ROUTES.home)}
        onReset={launch.resetScenario}
        onSection={(section) => router.navigate(APP_ROUTES[section])}
        onSelectModel={(id) => {
          launch.setSelectedId(id);
          router.navigate(APP_ROUTES.estimate);
        }}
        onToggleComparison={(id) => {
          const next = toggleComparisonSelection(launch.comparisonIds, id);
          if (!next.accepted) {
            router.navigate(swapModelHref(id));
            return;
          }
          launch.setComparisonIds(next.selectedIds);
          router.navigate(APP_ROUTES.compare);
        }}
        onToggleFavorite={(id) => void launch.toggleFavorite(id)}
        onTour={startTour}
        selectedComparisonIds={launch.comparisonIds}
        visible={open}
      />
    </>
  );
}
