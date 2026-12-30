import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { SwitchRow } from '../WorkloadForm';
import { createMobileTheme } from '@/theme/tokens';

let mockDark = false;
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme: create } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: mockDark, theme: create(mockDark, 'cobalt', 'cool') }) };
});

test.each([false, true])(
  'the knob of a switch stands out from its card on Android (dark: %s)',
  async (dark) => {
    mockDark = dark;
    jest.replaceProperty(Platform, 'OS', 'android');
    const theme = createMobileTheme(dark, 'cobalt', 'cool');
    const view = await render(<SwitchRow label="Batch" onChange={() => undefined} value={false} />);
    const knob = view.getByLabelText('Batch').props.thumbTintColor;
    expect(knob).toBe(dark ? theme.text : '#FFFFFF');
    expect(knob).not.toBe(theme.borderStrong);
  },
);
