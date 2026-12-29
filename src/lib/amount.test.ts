import { describe, expect, it } from 'vitest';
import { fitAmount, readAmount, showAmount } from './amount';

describe('readAmount', () => {
  it.each([
    ['5000', 5000],
    ['5,000', 5000],
    ['1,234,567', 1234567],
    ['$12.50', 12.5],
    ['60%', 60],
    ['200k', 200000],
    ['1.1K', 1100],
    ['2m', 2000000],
    [' 12 000 ', 12000],
    ['12.', 12],
    ['.5', 0.5],
    ['-3', -3],
  ])('reads %s', (text, value) => {
    expect(readAmount(text)).toEqual({ kind: 'number', value });
  });

  it('treats a cleared box as empty, not as zero', () => {
    expect(readAmount('')).toEqual({ kind: 'empty' });
    expect(readAmount('  ')).toEqual({ kind: 'empty' });
  });

  it.each(['1,5', 'lots', '1e9', '1.2.3', '-', '5,00'])('does not guess at %s', (text) => {
    expect(readAmount(text)).toEqual({ kind: 'unreadable' });
  });
});

describe('fitAmount', () => {
  const turns = { min: 1, max: 200, whole: true };

  it('says nothing when the amount is used as typed', () => {
    expect(fitAmount(12, turns)).toEqual({ value: 12, message: '' });
  });

  it('never changes an amount without saying what it used', () => {
    expect(fitAmount(0, turns)).toEqual({ value: 1, message: 'Enter at least 1. Costs use 1.' });
    expect(fitAmount(5000, turns).value).toBe(200);
    expect(fitAmount(5000, turns).message).toMatch(/200/);
    expect(fitAmount(2.5, turns).value).toBe(3);
    expect(fitAmount(2.5, turns).message).toMatch(/Whole numbers only/);
  });
});

describe('showAmount', () => {
  it('groups thousands and keeps the decimals that were given', () => {
    expect(showAmount(100000000)).toBe('100,000,000');
    expect(showAmount(0.125)).toBe('0.125');
  });
});
