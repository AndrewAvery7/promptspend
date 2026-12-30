import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, type ScrollViewInstance } from 'react-native';

import type { Model } from '@promptspend/core';

import { AppFooter } from '@/components/AppFooter';
import { AppText as Text } from '@/components/AppText';
import { ModelDetails } from '@/components/ModelDetails';
import { PriceList } from '@/components/PriceList';
import { PriceGate, PriceNotice, Screen, useScreenWidth } from '@/components/Screen';
import { SearchButton } from '@/components/SearchButton';
import { sectionSwitch } from '@/components/SectionSwitcher';
import { SETTINGS_TITLES, SettingsBody } from '@/components/SettingsViews';
import { IconButton, ScreenHeader, useUiStyles } from '@/components/ui';
import { ValueMap } from '@/components/ValueMap';
import { checkedWords } from '@/lib/checkedWords';
import { APP_ROUTES, settingsHref, type SettingsView } from '@/lib/routes';
import { useLaunchState } from '@/state/useLaunchState';
import { pricingDate } from '@/state/useScenarioPricing';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

/**
 * Prices, and the settings pages behind the gear on Home (`?view=`). They share
 * one screen so the names in the usage statistics stay as they were.
 */
export default function PricesScreen() {
  const { view } = useLocalSearchParams<{ view?: string | string[] }>();
  const name = Array.isArray(view) ? view[0] : view;
  return name && name in SETTINGS_TITLES ? <Settings view={name as SettingsView} /> : <Prices />;
}

function Prices() {
  const router = useRouter();
  const ui = useUiStyles();
  const { wide } = useScreenWidth();
  const { catalogResult, comparisonIds, favorites, pricingDay, toggleFavorite } = useLaunchState();
  const [details, setDetails] = useState<Model | null>(null);
  const catalog = catalogResult?.catalog;
  const asOf = pricingDate(pricingDay);
  const sections = sectionSwitch(wide, 'text', 'prices');
  const map = catalog && (
    <ValueMap
      asOf={asOf}
      catalog={catalog}
      key={String(wide)}
      onOpen={setDetails}
      selectedIds={comparisonIds}
      startOpen={wide}
    />
  );
  return (
    <Screen
      after={
        catalog &&
        details && (
          <ModelDetails asOf={asOf} catalog={catalog} model={details} onClose={() => setDetails(null)} />
        )
      }
      description="Current AI model prices, where each comes from, and what it has done."
      header={
        <ScreenHeader
          actions={
            <>
              <IconButton
                icon="notifications-outline"
                label="Price alerts"
                onPress={() => router.navigate(settingsHref('alerts'))}
              />
              <SearchButton />
            </>
          }
          center={sections.center}
          title="Prices"
        />
      }
      lead={sections.lead}
      side={wide ? map : undefined}
      testID="prices-scroll-view"
      title="AI model prices — PromptSpend"
    >
      <PriceGate />
      <PriceNotice />
      {catalog && (
        <>
          <Text style={ui.note}>
            {catalog.primaryModels.length} models, {catalog.selectableModels.length} still sold ·{' '}
            {checkedWords(catalog)} · dollars per million tokens
          </Text>
          <PriceList
            asOf={asOf}
            catalog={catalog}
            onOpen={setDetails}
            onToggleWatched={(id) => void toggleFavorite(id)}
            watchedIds={favorites}
          />
          {!wide && map}
        </>
      )}
    </Screen>
  );
}

function Settings({ view }: { view: SettingsView }) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { catalogResult, pricingDay } = useLaunchState();
  const back = useCallback(() => {
    if (view === 'settings') {
      router.setParams({ view: undefined });
      router.navigate(APP_ROUTES.home);
    } else {
      router.navigate(settingsHref());
    }
  }, [router, view]);
  useEffect(() => {
    scrollRef.current?.scrollTo?.({ animated: false, y: 0 });
  }, [view]);
  // The phone's own Back does what the arrow does.
  useEffect(() => {
    if (!isFocused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  }, [back, isFocused]);
  return (
    <Screen
      description="Appearance, price alerts, privacy and how PromptSpend checks its prices."
      header={<ScreenHeader onBack={back} title={SETTINGS_TITLES[view]} />}
      scrollRef={scrollRef}
      testID={`settings-${view}`}
      title={`${SETTINGS_TITLES[view]} — PromptSpend`}
    >
      <SettingsBody
        asOf={pricingDate(pricingDay)}
        catalog={catalogResult?.catalog ?? null}
        scrollRef={scrollRef}
        view={view}
      />
      <AppFooter />
    </Screen>
  );
}
