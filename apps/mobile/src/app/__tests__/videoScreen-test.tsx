import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import VideoScreen from '../video';
import { VideoEstimator } from '@/components/VideoSection';
import {
  BYTEDANCE_MODEL,
  EDIT_ONLY_MODEL,
  GOOGLE_MODEL,
  RETIRED_MODEL,
  RUNWAY_MODEL,
  XAI_MODEL,
  videoCatalogFixture,
} from '@/lib/testing/videoCatalogFixture';

const mockNavigate = jest.fn();
let mockParams: Record<string, string> = {};
const mockLoad = jest.fn();

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ navigate: mockNavigate }),
}));

jest.mock('@/data/videoCatalog', () => ({
  loadMobileVideoCatalog: () => mockLoad(),
  readSavedVideoCatalog: async () => null,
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

/** Per-token wording: never on a video screen, which prices by the second. */
const PER_TOKEN = /per\s+(1m|million)\s+tokens?|per[\s-]token|\/\s*1M\b/i;

function screen() {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 375, height: 812 },
        insets: { top: 44, bottom: 34, left: 0, right: 0 },
      }}
    >
      <VideoScreen />
    </SafeAreaProvider>
  );
}

/** Every string the screen renders, joined, for wording checks. */
function allText(node: unknown): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(allText).join(' ');
  if (node && typeof node === 'object' && 'children' in node)
    return allText((node as { children: unknown }).children);
  return '';
}

describe('Video screen', () => {
  beforeEach(() => {
    mockParams = {};
    mockNavigate.mockClear();
    mockLoad.mockReset();
    mockLoad.mockResolvedValue({
      catalog: videoCatalogFixture(),
      source: 'network',
      refreshedAt: new Date('2026-12-19T12:00:00Z'),
      warning: null,
    });
  });
  afterEach(cleanup);

  test('lists every video model per second, 720p prices first and cheapest first', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-model-list')).toBeTruthy());
    const rows = view.getAllByTestId(/^video-row-/).map((row) => row.props.testID);
    expect(rows).toEqual(
      [GOOGLE_MODEL, XAI_MODEL, BYTEDANCE_MODEL, RUNWAY_MODEL, RETIRED_MODEL, EDIT_ONLY_MODEL].map(
        (m) => `video-row-${m.id}`,
      ),
    );
    expect(view.getByTestId(`video-row-${GOOGLE_MODEL.id}`).props.accessibilityLabel).toBe(
      'Veo 3.1 Fast, Google. $0.10 a second at 720p with sound, $0.08 silent, from $0.08 a second.',
    );
    expect(view.getByTestId(`video-row-${RUNWAY_MODEL.id}`).props.accessibilityLabel).toBe(
      'Gen Test, Runway. No 720p price, from $0.05 a second. Preview.',
    );
    expect(view.getByText('480p · 720p · 1080p')).toBeTruthy();
    expect(view.getByText('Retired by its vendor')).toBeTruthy();
    expect(view.getByText('Edits video only')).toBeTruthy();
    expect(view.getByLabelText('Provider country: China (CN)')).toBeTruthy();
    expect(view.getByTestId('section-video').props.accessibilityState).toEqual({ selected: true });
  });

  test('opens a model page from the list', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId(`video-row-${XAI_MODEL.id}`)).toBeTruthy());
    await fireEvent.press(view.getByTestId(`video-row-${XAI_MODEL.id}`));
    expect(mockNavigate).toHaveBeenCalledWith(`/video?model=${XAI_MODEL.id}`);
  });

  test('a model page shows the resolution × sound grid, an 8-second clip, the offer, the source and the date', async () => {
    mockParams = { model: GOOGLE_MODEL.id };
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-model-detail')).toBeTruthy());
    expect(view.getAllByTestId(/^video-price-/).map((r) => r.props.testID)).toEqual([
      'video-price-table',
      'video-price-720p-on',
      'video-price-720p-off',
      'video-price-1080p-on',
      'video-price-1080p-off',
      'video-price-4K-on',
      'video-price-4K-off',
    ]);
    expect(view.getByText('720p · With sound')).toBeTruthy();
    expect(view.getByText('4K · Silent')).toBeTruthy();
    // 720p with sound and 1080p silent are both $0.10 a second.
    expect(view.getAllByText('$0.10/s')).toHaveLength(2);
    // 8 seconds at $0.10 (twice) and at $0.30.
    expect(view.getAllByText('8-second clip: $0.80')).toHaveLength(2);
    expect(view.getByText('8-second clip: $2.40')).toBeTruthy();
    expect(view.getByTestId('video-intro').props.children).toBeTruthy();
    expect(view.getByText(/Introductory offer until Jan 31, 2027: 50% off/)).toBeTruthy();
    expect(view.getByText(/longest clip one request returns is 8 seconds/)).toBeTruthy();
    expect(
      view.getByText(/Checked on the vendor.s page Dec 19, 2026; prices last moved Dec 10, 2026/),
    ).toBeTruthy();
    expect(view.queryByTestId('video-estimator')).toBeNull();
    await fireEvent.press(view.getByTestId('video-source-link'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      GOOGLE_MODEL.provenance.verifiedUrl,
      expect.anything(),
    );
    await fireEvent.press(view.getByLabelText('Back to all video models'));
    expect(mockNavigate).toHaveBeenCalledWith('/video');
  });

  test('a token-billed model shows its per-second working and its review flag, never a per-token price', async () => {
    mockParams = { model: BYTEDANCE_MODEL.id };
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-model-detail')).toBeTruthy());
    expect(view.getByText('How we worked it out')).toBeTruthy();
    expect(view.getByText(BYTEDANCE_MODEL.prices[1]!.working!)).toBeTruthy();
    expect(
      view.getByText(/We are double-checking this price: The vendor page and its calculator disagree/),
    ).toBeTruthy();
    expect(view.getAllByText('720p · Sound not priced apart')).toHaveLength(1);
    expect(allText(view.toJSON())).not.toMatch(PER_TOKEN);
  });

  test('a model page shows input-video and input-image charges, and sound that is not priced apart', async () => {
    mockParams = { model: XAI_MODEL.id };
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-model-detail')).toBeTruthy());
    expect(view.getByText('720p · Sound not priced apart')).toBeTruthy();
    expect(view.getByText('Input video: $0.05 a second.')).toBeTruthy();
    expect(view.getByText('Input images: $0.01 each')).toBeTruthy();
    expect(view.getByText(/charges a price per second of generated video/)).toBeTruthy();
  });

  test('an unknown model id falls back to the full list', async () => {
    mockParams = { model: 'no-such-model' };
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-model-list')).toBeTruthy());
    expect(view.getByText(/not listed/)).toBeTruthy();
  });

  test('the estimator opens on the website default and prices up to four models from the shared estimator', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-estimator')).toBeTruthy());
    // Defaults: 100 clips of 8 seconds at 720p with sound, no input video, one flagship per provider.
    await fireEvent.press(view.getByText('Change models'));
    await fireEvent.press(view.getByText('Edit'));
    expect(view.getByText('Models (3 of 4)')).toBeTruthy();
    expect(view.getByText('$80.00 a month')).toBeTruthy();
    expect(view.getByText('$112.00 a month')).toBeTruthy();
    expect(view.getByText('$202.40 a month')).toBeTruthy();
    expect(view.getByText('$0.10 a second · $0.80 a clip · $960.00 a year')).toBeTruthy();
    expect(view.queryByTestId(`pick-${RETIRED_MODEL.id}`)).toBeNull();
    expect(view.queryByTestId(`pick-${EDIT_ONLY_MODEL.id}`)).toBeNull();
    expect(view.getByTestId(`pick-${RUNWAY_MODEL.id}`)).toBeTruthy();
    expect(allText(view.toJSON())).not.toMatch(PER_TOKEN);

    await fireEvent.press(view.getByTestId('sound-off'));
    // Veo's silent 720p price is $0.08: 100 x 8 x 0.08 = $64.
    expect(view.getByText('$64.00 a month')).toBeTruthy();

    await fireEvent.press(view.getByTestId('sound-on'));
    await fireEvent.press(view.getByTestId('resolution-4K'));
    expect(view.getByText('$240.00 a month')).toBeTruthy();
    expect(view.getAllByText('no price listed at 4K with sound')).toHaveLength(2);

    await fireEvent.press(view.getByTestId('resolution-720p'));
    await fireEvent.changeText(view.getByLabelText('Input video per clip'), '2');
    // xAI charges $0.05 per input second: 100 x (8 x 0.14 + 2 x 0.05) = $122.
    expect(view.getByText('$122.00 a month')).toBeTruthy();
    expect(view.getAllByText('no input-video price listed; not included').length).toBe(2);

    await fireEvent.press(view.getByTestId(`pick-${GOOGLE_MODEL.id}`));
    expect(view.queryByTestId(`estimate-row-${GOOGLE_MODEL.id}`)).toBeNull();
    expect(view.getByText('Models (2 of 4)')).toBeTruthy();
  });

  test('fits a 375-point phone: price columns cannot push a row wider than the screen', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-model-list')).toBeTruthy());
    const row = view.getByTestId(`video-row-${GOOGLE_MODEL.id}`);
    const rowStyle = StyleSheet.flatten(
      typeof row.props.style === 'function' ? row.props.style({ pressed: false }) : row.props.style,
    );
    expect(rowStyle.width).toBeUndefined();
    const scroll = view.getByTestId('video-scroll-view');
    expect(scroll.props.horizontal).toBeFalsy();
  });

  test('keeps video prices from days ago, with the day they were downloaded', async () => {
    const view = await render(screen());
    await waitFor(() => expect(view.getByTestId('video-model-list')).toBeTruthy());
    expect(view.getByText(/^Prices last checked Dec 19.*\. Connect to update\.$/)).toBeTruthy();
  });

  test('fails closed with a clear message when video prices cannot load', async () => {
    mockLoad.mockRejectedValue(
      new Error('Video prices are unavailable until PromptSpend can download a current validated catalog.'),
    );
    const view = await render(screen());
    await waitFor(() => expect(view.getByText('We can’t get current video prices.')).toBeTruthy());
    expect(view.queryByTestId('video-model-list')).toBeNull();
  });
});

/** Estimate's fields are held to surviving a save (state/__tests__/fieldLimits-test.tsx). Here there is no save. */
test('keeps nothing that is typed, so nothing can be lost', async () => {
  const write = jest.spyOn(AsyncStorage, 'setItem');
  const view = await render(<VideoEstimator catalog={videoCatalogFixture()} />);
  await fireEvent.press(view.getByLabelText(/\. Edit$/));
  const fields = view.getAllByLabelText(/clip/i).filter(({ props }) => props.keyboardType);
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
