import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SpecialtyBadge } from '@/components/SpecialtyBadge';
import { lightTheme as mockLightTheme } from '@/theme/tokens';

jest.mock('@/theme/useMobileTheme', () => ({
  useMobileTheme: () => ({ theme: mockLightTheme }),
}));

describe('SpecialtyBadge', () => {
  test('labels a specialized model with its group, in its group hue', async () => {
    const screen = await render(<SpecialtyBadge model={{ specialty: 'healthcare' }} />);
    const label = screen.getByText('HEALTHCARE');
    expect(StyleSheet.flatten(label.props.style).color).toBe(mockLightTheme.specialty.healthcare);
    expect(screen.getByLabelText('Specialized model: Healthcare')).toBeTruthy();
  });

  test('still badges a group a newer catalog adds, in a neutral color', async () => {
    const screen = await render(<SpecialtyBadge model={{ specialty: 'finance' }} />);
    expect(StyleSheet.flatten(screen.getByText('SPECIALIZED').props.style).color).toBe(
      mockLightTheme.mutedText,
    );
  });

  test('renders nothing for a general-purpose model', async () => {
    const screen = await render(<SpecialtyBadge model={{}} />);
    expect(screen.toJSON()).toBeNull();
  });
});
