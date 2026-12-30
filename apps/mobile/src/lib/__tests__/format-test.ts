import * as core from '@promptspend/core';

import {
  formatClock,
  formatCount,
  formatDay,
  formatMoney,
  formatPercent,
  setRegionForTests,
} from '../format';

afterEach(() => setRegionForTests());

test('matches the website exactly in the United States', () => {
  setRegionForTests('en-US');
  for (const value of [0, 0.00042, 0.089, 7.5, 357, 10699.4, -1234, NaN]) {
    expect(formatMoney(value)).toBe(core.formatMoney(value));
  }
  expect(formatCount(1234567)).toBe('1,234,567');
  expect(formatDay('2026-12-27')).toBe('Dec 27');
});

test('swaps both separators, never one, and keeps U.S. dollars', () => {
  setRegionForTests('de-DE');
  expect(formatMoney(10699.4)).toBe('$10.699');
  expect(formatMoney(0.089)).toBe('$0,089');
  expect(formatCount(1234567)).toBe('1.234.567');
  expect(formatPercent(0.125, 1)).toBe('12,5%');
  expect(formatDay('2026-12-27')).toContain('27');
  expect(formatClock(new Date(2026, 11, 27, 21, 5), false)).toBe('21:05');
});

test('finds the separators in any region without formatToParts, as on the iPhone', () => {
  expect('formatToParts' in Intl.NumberFormat.prototype).toBe(false);
  const seen = ['en-IN', 'fr-FR', 'es-ES', 'pt-BR', 'ar-EG'].map((next) => {
    setRegionForTests(next);
    return `${formatMoney(12345)} ${formatMoney(0.089)}`;
  });
  expect(seen).toEqual([
    '$12,345 $0.089',
    '$12\u202f345 $0,089',
    '$12.345 $0,089',
    '$12.345 $0,089',
    '$12\u066c345 $0\u066b089',
  ]);
});
