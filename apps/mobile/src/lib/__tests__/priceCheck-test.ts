import {
  arePricesOld,
  oldPricesDay,
  oldPricesLine,
  priceCheckLine,
  PRICES_OLD_AFTER_MS,
} from '@/lib/priceCheck';

const now = new Date(2026, 11, 29, 14, 0);
const at = (hour: number, minute: number, day = 29) => new Date(2026, 11, day, hour, minute);
const line = (refreshedAt: Date, over = {}) =>
  priceCheckLine({ checking: false, failed: false, now, refreshedAt, ...over }).replace(/\u202f/g, ' ');

describe('when prices were downloaded', () => {
  test('saved prices while a check runs', () => {
    expect(line(at(9, 12), { checking: true })).toBe('Prices from 9:12 AM · checking…');
  });
  test('just checked, then checked at a time', () => {
    expect(line(at(13, 59))).toBe('Checked just now');
    expect(line(at(13, 30))).toBe('Checked at 1:30 PM');
  });
  test('a failed check says so', () => {
    expect(line(at(9, 12), { failed: true })).toBe('Prices from 9:12 AM · could not check for newer ones');
  });
  test('yesterday carries its date', () => {
    expect(line(at(21, 5, 28), { checking: true })).toBe('Prices from Dec 28, 9:05 PM · checking…');
  });
});

describe('prices over a day old', () => {
  test.each([
    ['just downloaded', 0, false],
    ['a moment short of a day', PRICES_OLD_AFTER_MS - 1, false],
    ['a day old', PRICES_OLD_AFTER_MS, true],
    ['a download that ended after the screen read the clock', -60_000, false],
    ['from a clock that has moved', -PRICES_OLD_AFTER_MS, true],
    ['of unknown age', NaN, true],
  ])('%s', (_label, age, old) => {
    expect(arePricesOld(new Date(now.getTime() - age), now)).toBe(old);
  });
  test('the day PromptSpend checked them, else the day they were downloaded', () => {
    expect(oldPricesDay(at(13, 0), now, '2026-12-29')).toBeNull();
    expect(oldPricesDay(at(9, 0, 26), now, '2026-12-25')).toBe('2026-12-25');
    expect(oldPricesDay(at(23, 30, 6), now, null)).toBe('2026-12-06');
  });
  test('the words, with the year once it is another one', () => {
    expect(oldPricesLine('2026-12-26', now)).toBe('Prices last checked Dec 26. Connect to update.');
    expect(oldPricesLine('2026-12-26', new Date(2027, 0, 4))).toBe(
      'Prices last checked Dec 26, 2026. Connect to update.',
    );
  });
});
