import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { TabName } from '@/components/TabName';
import { TABS } from '@/lib/tabBarLayout';

/** A fifth of the narrowest phone the app supports. */
const SPACE = 320 / TABS.length;

test('every tab name still fits its fifth of the screen at the largest text size', async () => {
  for (const { label } of TABS) {
    const view = await render(<TabName color="black">{label}</TabName>);
    const name = view.getByText(label);
    const { fontSize } = StyleSheet.flatten(name.props.style);
    // IBM Plex Sans semibold averages under 0.58 em a letter in these words.
    expect(label.length * fontSize! * 0.58 * name.props.maxFontSizeMultiplier).toBeLessThan(SPACE);
    await view.unmount();
  }
});
