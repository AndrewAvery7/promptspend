import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertSpeechAndReranking, type SpeechAndReranking } from '../unit-prices';
import type { RenderContext } from './render';
import { renderSpeechPage, SPEECH_PAGES, speechWarnings } from './speech-pages';

const prices: unknown = JSON.parse(
  readFileSync(resolve(__dirname, '../../../data/speech-and-reranking.json'), 'utf8'),
);
assertSpeechAndReranking(prices);
const list: SpeechAndReranking = structuredClone(prices);
const READ = new Date('2026-12-30T12:00:00Z');
for (const row of [
  ...list.recorded,
  ...list.live,
  ...list.textToSpeech,
  ...list.reranking,
  ...list.noUnitPrice,
])
  row.readOn = '2026-12-30';
const after = (days: number): Date => new Date(READ.getTime() + days * 86_400_000);

const CTX: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/site.css',
  hashInline: () => "'sha256-x'",
  apiUrl: 'https://api.promptspend.dev',
  generatedAt: READ.toISOString(),
};
const page = (path: string, asOf = READ, from = list): string =>
  renderSpeechPage(
    SPEECH_PAGES.find((entry) => entry.path === path)!,
    from,
    asOf,
    '/assets/u.js',
    CTX,
  );

describe('the speech and re-ranking pages', () => {
  it('list every price with its source, and the bill for the opening figures', () => {
    const html = page('/speech-to-text/');
    for (const row of [...list.recorded, ...list.live]) expect(html).toContain(`href="${row.url}"`);
    // 10,000 minutes at $0.0045 is $45.
    expect(html).toMatch(/gpt-transcribe<\/a>[\s\S]{0,400}?\$0\.0045 per minute[\s\S]{0,100}?\$45\.00/);
    expect(html).toContain('10,000 minutes × $0.0045');
    expect(html.match(/Checked Dec 30, 2026/g)).toHaveLength(2);
  });

  it('say how many share the lowest price rather than naming one as the winner', () => {
    expect(page('/text-to-speech/')).toMatch(/run from \$4\.00 \([^)]+, and \d+ more at that price\)/);
  });

  it('name the vendors with no unit price instead of guessing one', () => {
    const html = page('/reranking/');
    expect(html).toContain('No public unit price');
    expect(html).toMatch(/cohere\.com\/pricing"[^>]*>Cohere<\/a> says what one search covers/);
    expect(page('/speech-to-text/')).not.toContain('Mixedbread');
  });

  it('show a coming price before its day and charge it after', () => {
    expect(page('/text-to-speech/')).toContain(
      // 1M / 850 x 1,500 tokens x $18 per 1M is $31.76, and 250,000 text tokens at $1 are $0.25.
      'From Jan 1, 2027: $1 text in, $18 audio out, per 1M tokens. This bill becomes $32.01.',
    );
    const html = page('/text-to-speech/', after(2));
    expect(html).not.toContain('From Jan 1, 2027');
    expect(html).toContain('$1 text in, $18 audio out, per 1M tokens');
  });

  it('drop a model once its vendor has shut it down, and say so in the build', () => {
    expect(page('/text-to-speech/')).toContain('>tts-1<');
    expect(page('/text-to-speech/', after(7))).not.toContain('>tts-1<');
    expect(page('/text-to-speech/', after(7))).not.toContain('gpt-4o-mini-tts');
    expect(speechWarnings(list, after(7)).join('\n')).toContain('OpenAI tts-1 was shut down on 2027-01-06');
  });

  it('are quiet at 45 days, ask for a reading after that, and show nothing after 90', () => {
    const lasting = structuredClone(list);
    for (const rows of [lasting.recorded, lasting.live, lasting.textToSpeech, lasting.reranking])
      for (const row of rows) delete row.ends;
    expect(speechWarnings(lasting, after(45))).toEqual([]);
    expect(speechWarnings(lasting, after(46)).join()).toContain('due to be read again');
    expect(page('/reranking/', after(90))).toContain('rerank-3');
    const old = page('/reranking/', after(91));
    expect(old).not.toMatch(/rerank-3|<table|\/assets\/u\.js|Cohere<\/a>/);
    expect(old).toContain('taken them down until we read them again');
  });

  it('keep what is typed out of the measuring tags', () => {
    for (const { path } of SPEECH_PAGES)
      for (const [box] of page(path).matchAll(/<input [^>]*type="number"[^>]*>/g))
        expect(box).toContain('data-no-clarity="secret"');
  });
});
