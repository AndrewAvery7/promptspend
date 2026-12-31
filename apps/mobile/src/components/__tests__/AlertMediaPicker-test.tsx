/** Image and video models in the email alert list, and the ones followed elsewhere that a save must keep. */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Catalog, type PricingCatalog } from '@promptspend/core';

import { EmailAlertCenter } from '@/components/EmailAlertCenter';
import { loadAlertMediaModels, type AlertMediaModel } from '@/data/alertMediaModels';
import {
  fetchAlertsConfig,
  requestEmailManagementCode,
  saveEmailAlertPreferences,
  subscribeEmailAlerts,
  verifyEmailManagementCode,
} from '@/lib/emailAlerts';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});
jest.mock('react-native-webview', () => ({ WebView: () => null }));
jest.mock('@/components/GuidedTour', () => ({
  TourTarget: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});
jest.mock('@/lib/usageStats', () => ({ trackEvent: jest.fn() }));
jest.mock('@/data/alertMediaModels', () => ({ loadAlertMediaModels: jest.fn() }));
jest.mock('@/lib/emailAlerts', () => ({
  ...jest.requireActual('@/lib/emailAlerts'),
  fetchAlertsConfig: jest.fn(),
  requestEmailManagementCode: jest.fn(),
  saveEmailAlertPreferences: jest.fn(),
  subscribeEmailAlerts: jest.fn(),
  verifyEmailManagementCode: jest.fn(),
}));

const data: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: '2026-12-31T12:00:00.000Z',
  providers: [{ id: 'example', name: 'Example', country: 'US', pricingUrl: 'https://example.com/pricing' }],
  models: [
    {
      id: 'text-one',
      providerId: 'example',
      displayName: 'Text One',
      status: 'current',
      contextWindow: 100_000,
      pricing: { input: 1, output: 3 },
      tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 2 },
      capabilities: { reasoning: false, vision: false },
      provenance: {
        source: 'vendor',
        lastVerified: '2026-12-31',
        verifiedUrl: 'https://example.com/pricing',
      },
    },
  ],
};
const catalog = new Catalog(data);
const media = (id: string, kind: 'image' | 'video', retired = false): AlertMediaModel => ({
  id,
  name: `Name of ${id}`,
  vendor: 'Maker',
  country: 'CN',
  kind,
  retired,
});
const MODELS = [media('pic-one', 'image'), media('clip-one', 'video'), media('clip-old', 'video', true)];

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(fetchAlertsConfig)
    .mockResolvedValue({ emailEnabled: true, turnstileRequired: false, turnstileSiteKey: null });
  jest.mocked(loadAlertMediaModels).mockResolvedValue({ models: MODELS, missing: [] });
  jest.mocked(subscribeEmailAlerts).mockResolvedValue({ ok: true, pending: true });
  jest.mocked(requestEmailManagementCode).mockResolvedValue({ ok: true, pending: true });
  jest.mocked(saveEmailAlertPreferences).mockResolvedValue({ ok: true });
});

const manage = async (models: string[]) => {
  jest.mocked(verifyEmailManagementCode).mockResolvedValue({
    ok: true,
    token: 'token',
    preferences: {
      cadence: 'weekly',
      email: 'reader@example.com',
      models,
      scope: 'followed',
      status: 'active',
    },
  });
  const view = await render(<EmailAlertCenter catalog={catalog} />);
  await fireEvent.press(await view.findByText('Manage alerts'));
  await fireEvent.changeText(view.getByLabelText('Email address for price alerts'), 'reader@example.com');
  await fireEvent.press(view.getByText('Email my secure code'));
  await fireEvent.changeText(await view.findByLabelText('Six-digit management code'), '123456');
  await fireEvent.press(view.getByText('Verify and open preferences'));
  await view.findByText('Save alert preferences');
  return view;
};

test('the two lists are read only when the picker opens', async () => {
  const view = await render(<EmailAlertCenter catalog={catalog} />);
  await view.findByText('Any text, image or video model.');
  expect(loadAlertMediaModels).not.toHaveBeenCalled();
});

test('an image and a video model can be found, chosen and signed up for', async () => {
  const view = await render(<EmailAlertCenter catalog={catalog} />);
  await fireEvent.changeText(
    await view.findByLabelText('Email address for price alerts'),
    'reader@example.com',
  );
  await fireEvent.press(view.getByText('Only selected models'));
  await fireEvent.press(await view.findByText('Name of pic-one'));
  expect(view.getByText('Maker · CN · image')).toBeTruthy();
  expect(view.queryByText('Name of clip-old')).toBeNull();
  await fireEvent.changeText(view.getByLabelText('Search models for alerts'), 'video');
  expect(view.queryByText('Name of pic-one')).toBeNull();
  await fireEvent.press(view.getByText('Name of clip-one'));
  await fireEvent.press(view.getByText('Done'));
  await fireEvent.press(view.getByText('Send confirmation email'));
  await waitFor(() => expect(subscribeEmailAlerts).toHaveBeenCalled());
  expect(jest.mocked(subscribeEmailAlerts).mock.calls[0]?.[0].models).toEqual(['pic-one', 'clip-one']);
});

test('saving keeps the image and video models followed on the website', async () => {
  const view = await manage(['text-one', 'pic-one', 'clip-old', 'newer-than-this-phone']);
  await fireEvent.press(view.getByText('Save alert preferences'));
  await waitFor(() => expect(saveEmailAlertPreferences).toHaveBeenCalled());
  expect(jest.mocked(saveEmailAlertPreferences).mock.calls[0]?.[1].models).toEqual([
    'text-one',
    'pic-one',
    'clip-old',
    'newer-than-this-phone',
  ]);
});

test('a list that did not load is named, its followed models survive, and reopening tries again', async () => {
  jest.mocked(loadAlertMediaModels).mockResolvedValueOnce({ models: [MODELS[0]!], missing: ['video'] });
  const view = await manage(['clip-one']);
  await fireEvent.press(view.getByText('Edit 1 selected'));
  expect(await view.findByText(/The video models could not be loaded/)).toBeTruthy();
  await fireEvent.press(view.getByText('Name of pic-one'));
  await fireEvent.press(view.getByText('Done'));
  await fireEvent.press(view.getByText('Edit 2 selected'));
  expect(await view.findByText('Name of clip-one')).toBeTruthy();
  expect(view.queryByText(/could not be loaded/)).toBeNull();
  await fireEvent.press(view.getByText('Done'));
  await fireEvent.press(view.getByText('Save alert preferences'));
  await waitFor(() => expect(saveEmailAlertPreferences).toHaveBeenCalled());
  expect(jest.mocked(saveEmailAlertPreferences).mock.calls[0]?.[1].models).toEqual(['clip-one', 'pic-one']);
});
