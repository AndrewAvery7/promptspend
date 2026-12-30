import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ImagesScreen from '../images';
import { ImageEstimator } from '@/components/ImagesSection';
import {
  GOOGLE_MODEL,
  OPENAI_MODEL,
  RETIRED_MODEL,
  XAI_MODEL,
  imageCatalogFixture,
} from '@/lib/testing/imageCatalogFixture';

const mockNavigate = jest.fn();
let mockParams: Record<string, string> = {};
const mockLoad = jest.fn();

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ navigate: mockNavigate }),
}));

jest.mock('@/data/imageCatalog', () => ({
  loadMobileImageCatalog: () => mockLoad(),
  readSavedImageCatalog: async () => null,
}));

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));

jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

// The frame is shared with every tab; what it needs from the app is not under test here.
jest.mock('@/state/useLaunchState', () => ({
  ...jest.requireActual('@/state/useLaunchState'),
  useLaunchState: () => ({ catalogResult: null, refreshing: false }),
}));

jest.mock('@/components/SearchButton', () => ({ SearchButton: () => null }));

jest.mock('@/components/WebDocumentHead', () => ({ WebDocumentHead: () => null }));

function screen() {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 375, height: 812 },
        insets: { top: 44, bottom: 34, left: 0, right: 0 },
      }}
    >
      <ImagesScreen />
    </SafeAreaProvider>
  );
}

describe('Images screen', () => {
  beforeEach(() => {
    mockParams = {};
    mockNavigate.mockClear();
    mockLoad.mockReset();
    mockLoad.mockResolvedValue({
      catalog: imageCatalogFixture(),
      source: 'network',
      refreshedAt: new Date('2026-12-19T12:00:00Z'),
      warning: null,
    });
  });
  afterEach(cleanup);

  test('lists every image model with its provider, 1K price and from price, cheapest first', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('image-model-list')).toBeTruthy());
    const rows = view.getAllByTestId(/^image-row-/).map((row) => row.props.testID);
    expect(rows).toEqual(
      [RETIRED_MODEL, OPENAI_MODEL, XAI_MODEL, GOOGLE_MODEL].map((m) => `image-row-${m.id}`),
    );
    const google = view.getByTestId(`image-row-${GOOGLE_MODEL.id}`);
    expect(google.props.accessibilityLabel).toBe('Nano Banana 2, Google. $0.067 per 1K image, from $0.067.');
    expect(view.getAllByLabelText('Provider country: United States (US)').length).toBeGreaterThan(0);
    expect(view.getByText('Retired by its vendor')).toBeTruthy();
    expect(view.getByTestId('section-images').props.accessibilityState).toEqual({ selected: true });
  });

  test('opens a model page from the list', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId(`image-row-${XAI_MODEL.id}`)).toBeTruthy());
    await fireEvent.press(view.getByTestId(`image-row-${XAI_MODEL.id}`));
    expect(mockNavigate).toHaveBeenCalledWith(`/images?model=${XAI_MODEL.id}`);
  });

  test('a model page shows every size and quality, the source and the check date', async () => {
    mockParams = { model: XAI_MODEL.id };
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('image-model-detail')).toBeTruthy());
    expect(view.getByText('1K · Low')).toBeTruthy();
    expect(view.getByText('1K · Medium')).toBeTruthy();
    expect(view.getByText('2K · Low')).toBeTruthy();
    expect(view.getByText('2K · Medium')).toBeTruthy();
    expect(view.getByText(/Checked on the vendor.s page Dec 19, 2026/)).toBeTruthy();
    expect(view.getByText(/Input images: \$0.01 each/)).toBeTruthy();
    expect(view.queryByTestId('image-estimator')).toBeNull();
    await fireEvent.press(view.getByTestId('image-source-link'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      XAI_MODEL.provenance.verifiedUrl,
      expect.anything(),
    );
    await fireEvent.press(view.getByLabelText('Back to all image models'));
    expect(mockNavigate).toHaveBeenCalledWith('/images');
  });

  test('a calculated price shows its working plainly', async () => {
    mockParams = { model: OPENAI_MODEL.id };
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('image-model-detail')).toBeTruthy());
    expect(view.getAllByText('How we worked it out')).toHaveLength(2);
    expect(view.getByText(OPENAI_MODEL.prices[0]!.working!)).toBeTruthy();
  });

  test('an unknown model id falls back to the full list', async () => {
    mockParams = { model: 'no-such-model' };
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('image-model-list')).toBeTruthy());
    expect(view.getByText(/not listed/)).toBeTruthy();
  });

  test('the estimator prices up to four models from the shared estimator', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('image-estimator')).toBeTruthy());
    // Defaults: 1,000 images, 1K, standard, no input images, one flagship per provider.
    await fireEvent.press(view.getByText('Change models'));
    await fireEvent.press(view.getByText('Edit'));
    expect(view.getByText('Models (3 of 4)')).toBeTruthy();
    expect(view.getByTestId(`estimate-row-${GOOGLE_MODEL.id}`)).toBeTruthy();
    expect(view.getByText('$60.00 a month')).toBeTruthy();
    expect(view.getByText('$67.00 a month')).toBeTruthy();
    expect(view.queryByTestId(`pick-${RETIRED_MODEL.id}`)).toBeNull();

    await fireEvent.press(view.getByTestId('size-4K'));
    expect(view.getByText('$151.00 a month')).toBeTruthy();
    expect(view.getAllByText('no price listed at 4K').length).toBe(2);

    await fireEvent.press(view.getByTestId('size-1K'));
    await fireEvent.changeText(view.getByLabelText('Input images per image'), '2');
    // xAI charges $0.01 per input image: 1,000 x (0.06 + 0.02) = $80.
    expect(view.getByText('$80.00 a month')).toBeTruthy();

    await fireEvent.press(view.getByTestId(`pick-${GOOGLE_MODEL.id}`));
    expect(view.queryByTestId(`estimate-row-${GOOGLE_MODEL.id}`)).toBeNull();
    expect(view.getByText('Models (2 of 4)')).toBeTruthy();
  });

  test('keeps image prices from days ago, with the day they were downloaded', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('image-model-list')).toBeTruthy());
    expect(view.getByText(/^Prices last checked Dec 19.*\. Connect to update\.$/)).toBeTruthy();
  });

  test('fails closed with a clear message when image prices cannot load', async () => {
    mockLoad.mockRejectedValue(
      new Error('Image prices are unavailable until PromptSpend can download a current validated catalog.'),
    );
    const view = await render(screen());
    await waitFor(() => expect(view.getByText('We can’t get current image prices.')).toBeTruthy());
    expect(view.queryByTestId('image-model-list')).toBeNull();
  });
});

/** Estimate's fields are held to surviving a save (state/__tests__/fieldLimits-test.tsx). Here there is no save. */
test('keeps nothing that is typed, so nothing can be lost', async () => {
  const write = jest.spyOn(AsyncStorage, 'setItem');
  const view = await render(<ImageEstimator catalog={imageCatalogFixture()} />);
  await fireEvent.press(view.getByLabelText(/\. Edit$/));
  const fields = view.getAllByLabelText(/images/i).filter(({ props }) => props.keyboardType);
  expect(fields.length).toBeGreaterThan(0);
  for (const field of fields)
    for (const value of ['1', '100']) {
      await fireEvent.changeText(field, value);
      await fireEvent(field, 'blur');
    }
  expect(view.queryByRole('button', { name: /\bsave\b/i })).toBeNull();
  expect(write).not.toHaveBeenCalled();
  await view.unmount();
});
