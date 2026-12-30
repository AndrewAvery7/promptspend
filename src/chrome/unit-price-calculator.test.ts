import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderSpeechPage, SPEECH_PAGES } from '@/lib/seo/speech-pages';
import { assertSpeechAndReranking } from '@/lib/unit-prices';
import { figureOf, initUnitPriceCalculator } from './unit-price-calculator';

const prices: unknown = JSON.parse(
  readFileSync(resolve(__dirname, '../../data/speech-and-reranking.json'), 'utf8'),
);
assertSpeechAndReranking(prices);
const READ = new Date(`${prices.recorded[0]!.readOn}T12:00:00Z`);

function open(path: string, now = READ): void {
  document.body.innerHTML = renderSpeechPage(
    SPEECH_PAGES.find((page) => page.path === path)!,
    prices as Parameters<typeof renderSpeechPage>[1],
    READ,
    undefined,
    {
      siteUrl: 'https://promptspend.com',
      basePath: '/',
      cssPath: '/assets/site.css',
      hashInline: () => "'sha256-x'",
      apiUrl: 'https://api.promptspend.dev',
      generatedAt: READ.toISOString(),
    },
  ).replace(/[\s\S]*<body[^>]*>/, '');
  initUnitPriceCalculator(document, now);
}
function type(name: string, value: string): void {
  const input = document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const row = (name: string): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>('tr[data-row]')].find(
    (tr) => tr.querySelector('.r-name')!.textContent === name,
  )!;
const bill = (name: string): string => row(name).querySelector('.up-bill')!.textContent!;

describe('the speech and re-ranking calculator', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('opens on the figures the page was drawn with', () => {
    open('/speech-to-text/');
    expect(bill('gpt-transcribe')).toBe('$45.00');
    expect(document.querySelector('.ie-needs-js')!.hasAttribute('hidden')).toBe(true);
    expect(document.querySelector('.up-status')!.textContent).toContain('Cheapest for live audio');
  });

  it('keeps a voice billed by its audio in its place while the pace box is empty', () => {
    open('/text-to-speech/');
    const before = bill('Gemini 3.8 Flash-Lite TTS');
    type('charactersPerMinute', '');
    expect(bill('Gemini 3.8 Flash-Lite TTS')).toBe(before);
    type('characters', '2000000');
    expect(row('Gemini 3.8 Flash-Lite TTS').textContent).toContain('This bill becomes $42.85.');
  });

  it('reworks every bill, shows the sum and names the cheapest', () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    open('/speech-to-text/');
    type('minutes', '60000');
    expect(bill('gpt-transcribe')).toBe('$270');
    expect(row('gpt-transcribe').textContent).toContain('60,000 minutes × $0.0045');
    expect(document.querySelector('.up-status')!.textContent).toMatch(
      /^Cheapest for recorded audio: .+ a month\. Cheapest for live audio: .+ a month\.$/,
    );
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it('puts the cheapest first again when the figures change who that is', () => {
    open('/reranking/');
    const order = (): string[] => [...document.querySelectorAll('.r-name')].map((cell) => cell.textContent!);
    type('documentTokens', '50');
    type('documents', '5');
    expect(order().indexOf('rerank-3')).toBeLessThan(order().indexOf('Ranking API'));
    type('documents', '100');
    type('documentTokens', '480');
    expect(order().indexOf('Ranking API')).toBeLessThan(order().indexOf('rerank-3'));
    // Three of them cost $100 here, so no one of them is named as the winner alone.
    expect(document.querySelector('.up-status')!.textContent).toMatch(
      /\$100 a month, and 2 more at that price\.$/,
    );
  });

  it('charges a coming price from its day even on a page built before it', () => {
    open('/text-to-speech/', new Date('2027-01-02T12:00:00Z'));
    expect(row('Gemini 3.8 Flash TTS').textContent).toContain('$1 text in, $18 audio out');
    expect(row('Gemini 3.8 Flash TTS').textContent).not.toContain('From Jan 1, 2027');
  });

  it('reads anything it cannot use as nothing', () => {
    expect(['', 'abc', '-5', '1e400', '12.6'].map(figureOf)).toEqual([0, 0, 0, 0, 13]);
    open('/reranking/');
    type('searches', '');
    expect(bill('rerank-3')).toBe('$0');
    expect(document.querySelector('.up-status')!.textContent).toBe('');
  });
});
