import { render } from '@testing-library/react-native';

import { FreshnessChip } from '@/components/FreshnessChip';

jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ isDark: false, theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

describe('FreshnessChip', () => {
  test('says in one line when prices were checked and last moved, and wraps instead of being cut', async () => {
    const view = await render(
      <FreshnessChip
        freshness={{ ageDays: 0, checkedOn: '2026-09-09', level: 'fresh' }}
        pricesChangedOn="2026-09-01"
      />,
    );
    expect(view.getByText('Prices checked today · last change Sep 1').props.numberOfLines).toBeUndefined();
  });

  test('gives the day once a check is old, and says so when it is unknown', async () => {
    const old = await render(
      <FreshnessChip freshness={{ ageDays: 9, checkedOn: '2026-09-09', level: 'stale' }} />,
    );
    expect(old.getByText('Prices last checked Sep 9')).toBeTruthy();
    const unknown = await render(
      <FreshnessChip freshness={{ ageDays: null, checkedOn: null, level: 'stale' }} />,
    );
    expect(unknown.getByText('We can’t tell when prices were last checked')).toBeTruthy();
  });
});
