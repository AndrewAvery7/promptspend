import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { QuietSwitch } from '@/components/ui';
import { APP_ROUTES, pricesSectionHref } from '@/lib/routes';

export type PriceSection = 'images' | 'text' | 'video';

const SECTIONS = [
  { hint: 'Shows text models', id: 'text', label: 'Text' },
  { hint: 'Shows image models', id: 'images', label: 'Images' },
  { hint: 'Shows video models', id: 'video', label: 'Video' },
] as const;

/** Its two places: in the title row on a wide screen, above the page on any other. */
export function sectionSwitch(wide: boolean, current: PriceSection, from: 'estimate' | 'prices') {
  const control = <SectionSwitcher current={current} from={from} />;
  return wide ? { center: <View style={styles.wide}>{control}</View> } : { lead: control };
}

/** Text, Images and Video, on the two tabs where they apply. `from` is the tab to come back to. */
export function SectionSwitcher({
  current,
  from = 'estimate',
}: {
  current: PriceSection;
  from?: 'estimate' | 'prices';
}) {
  const router = useRouter();
  return (
    <QuietSwitch
      label="What to price"
      onChange={(id) => {
        if (id === 'text') router.navigate(from === 'prices' ? APP_ROUTES.data : APP_ROUTES.estimate);
        else router.navigate(from === 'prices' ? pricesSectionHref(id) : APP_ROUTES[id]);
      }}
      options={SECTIONS.map((section) => ({
        ...section,
        name: `${section.label} prices`,
        testID: `section-${section.id}`,
      }))}
      value={current}
    />
  );
}

const styles = StyleSheet.create({ wide: { width: 320 } });
