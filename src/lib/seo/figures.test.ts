import { describe, expect, it } from 'vitest';
import { inBrackets, rateFigure, ratePhrase, writeDays, writeDaysInHtml } from './figures';

describe('a price', () => {
  it('never has one decimal, in a sentence or in a column', () => {
    expect([4, 0.2, 2.5, 0.281, 0.0036].map(ratePhrase)).toEqual([
      '$4',
      '$0.20',
      '$2.50',
      '$0.281',
      '$0.0036',
    ]);
    expect([4, 0.2, 2.5, 0.281, 0].map(rateFigure)).toEqual(['$4.00', '$0.20', '$2.50', '$0.281', '$0.00']);
  });
});

describe('a day', () => {
  it('is written out in U.S. order', () => {
    expect(writeDays('read 2026-12-28.')).toBe('read Dec 28, 2026.');
    expect(writeDays('(2026-12-01 to 2026-12-28)')).toBe('(Dec 1, 2026 to Dec 28, 2026)');
  });

  it('is left alone inside an id, a file name, a timestamp and an impossible date', () => {
    for (const text of ['gpt-5.4-2026-03-05', '2026-12-28T06:00:00Z', 'v1/2026-12-28.json', '2026-13-40'])
      expect(writeDays(text)).toBe(text);
  });

  it('changes only the words of a page: not attributes, code or a vendor’s quote', () => {
    expect(
      writeDaysInHtml(
        '<p id="2026-12-28">On <time datetime="2026-12-28">2026-12-28</time> <code>2026-12-28</code> <q>until <b>2026-12-28</b></q> 2026-12-28</p>',
      ),
    ).toBe(
      '<p id="2026-12-28">On <time datetime="2026-12-28">Dec 28, 2026</time> <code>2026-12-28</code> <q>until <b>2026-12-28</b></q> Dec 28, 2026</p>',
    );
  });
});

it('takes a name’s own brackets off before it goes inside a pair', () => {
  expect(inBrackets('Alibaba (Qwen)')).toBe('Alibaba Qwen');
  expect(inBrackets('Google')).toBe('Google');
});
