import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SectionSwitcher } from '@/components/SectionSwitcher';
import { lightTheme as mockLightTheme } from '@/theme/tokens';

const mockNavigate = jest.fn();

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock('@/theme/useMobileTheme', () => ({ useMobileTheme: () => ({ theme: mockLightTheme }) }));

describe('SectionSwitcher', () => {
  beforeEach(() => mockNavigate.mockClear());
  afterEach(cleanup);

  test('shows Text, Images and a Video label marked soon, like the website', async () => {
    const view = await render(<SectionSwitcher current="text" />);
    expect(view.getByText('Text')).toBeTruthy();
    expect(view.getByText('Images')).toBeTruthy();
    expect(view.getByText('soon')).toBeTruthy();
    expect(view.getByRole('tab', { name: 'Text prices' })).toBeSelected();
    expect(view.getByRole('tab', { name: 'Images prices' })).not.toBeSelected();
  });

  test('Images opens the Images section and Text returns to the text prices', async () => {
    const text = await render(<SectionSwitcher current="text" />);
    await fireEvent.press(text.getByTestId('section-images'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/images');
    await text.unmount();

    const images = await render(<SectionSwitcher current="images" />);
    await fireEvent.press(images.getByTestId('section-text'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/home');
  });

  test('pressing the current section does nothing', async () => {
    const view = await render(<SectionSwitcher current="images" />);
    await fireEvent.press(view.getByTestId('section-images'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('Video is not tappable', async () => {
    const view = await render(<SectionSwitcher current="text" />);
    const video = view.getByTestId('section-video');
    expect(video.props.onPress).toBeUndefined();
    expect(view.queryByRole('tab', { name: /Video/ })).toBeNull();
    expect(video.props.accessibilityState).toEqual({ disabled: true });
  });

  test('fits a 375-point phone: three equal segments that shrink, no fixed widths', async () => {
    const view = await render(<SectionSwitcher current="text" />);
    for (const id of ['section-text', 'section-images', 'section-video']) {
      const style = StyleSheet.flatten(view.getByTestId(id).props.style);
      expect(style).toMatchObject({ flexBasis: 0, flexGrow: 1, flexShrink: 1, minWidth: 0 });
      expect(style.width).toBeUndefined();
    }
    const bar = view.getByLabelText('Pricing sections');
    expect(StyleSheet.flatten(bar.props.style).alignSelf).toBe('stretch');
  });
});
