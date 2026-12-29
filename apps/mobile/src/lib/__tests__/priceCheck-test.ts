import { priceCheckLine } from '@/lib/priceCheck';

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
