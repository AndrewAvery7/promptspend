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

  test('shows Text, Images and Video as three tabs, like the website', async () => {
    const view = await render(<SectionSwitcher current="text" />);
    expect(view.getByText('Text')).toBeTruthy();
    expect(view.getByText('Images')).toBeTruthy();
    expect(view.getByText('Video')).toBeTruthy();
    expect(view.queryByText('soon')).toBeNull();
    expect(view.getByRole('tab', { name: 'Text prices' })).toBeSelected();
    expect(view.getByRole('tab', { name: 'Images prices' })).not.toBeSelected();
    expect(view.getByRole('tab', { name: 'Video prices' })).not.toBeSelected();
  });

  test('Images opens the Images section and Text returns to the text prices', async () => {
    const text = await render(<SectionSwitcher current="text" />);
    await fireEvent.press(text.getByTestId('section-images'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/images');
    await text.unmount();

    const images = await render(<SectionSwitcher current="images" />);
    await fireEvent.press(images.getByTestId('section-text'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/estimate');
  });

  test('on Prices, each section leads to that section of Prices', async () => {
    const text = await render(<SectionSwitcher current="text" from="prices" />);
    await fireEvent.press(text.getByTestId('section-video'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/video?from=prices');
    await text.unmount();
    const video = await render(<SectionSwitcher current="video" from="prices" />);
    await fireEvent.press(video.getByTestId('section-text'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/data');
  });

  test('pressing the current section does nothing', async () => {
    const view = await render(<SectionSwitcher current="images" />);
    await fireEvent.press(view.getByTestId('section-images'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('Video opens the Video section, and Text and Images leave it', async () => {
    const text = await render(<SectionSwitcher current="text" />);
    await fireEvent.press(text.getByTestId('section-video'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/video');
    await text.unmount();

    const video = await render(<SectionSwitcher current="video" />);
    expect(video.getByRole('tab', { name: 'Video prices' })).toBeSelected();
    await fireEvent.press(video.getByTestId('section-images'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/images');
    await fireEvent.press(video.getByTestId('section-text'));
    expect(mockNavigate).toHaveBeenLastCalledWith('/estimate');
    mockNavigate.mockClear();
    await fireEvent.press(video.getByTestId('section-video'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('fits a 375-point phone: three equal segments that shrink, no fixed widths', async () => {
    const view = await render(<SectionSwitcher current="text" />);
    for (const id of ['section-text', 'section-images', 'section-video']) {
      const style = StyleSheet.flatten(view.getByTestId(id).props.style);
      expect(style).toMatchObject({ flexBasis: 0, flexGrow: 1, flexShrink: 1, minWidth: 0 });
      expect(style.width).toBeUndefined();
    }
    const bar = view.getByLabelText('What to price');
    expect(StyleSheet.flatten(bar.props.style).alignSelf).toBe('stretch');
  });
});
