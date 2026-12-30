import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pricing from '../../public/data/pricing.json';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { renderBillCheckPage } from '@/lib/seo/bill-check-page';
import type { RenderContext } from '@/lib/seo/render';
import { parseUsage } from '@/lib/usage/parse';
import { billReport } from '@/lib/usage/report';
import { FRAME_SANDBOX, frameDocument, initBillCheck } from './bill-check';
import { initBillFrame } from './bill-frame';

const catalog = new Catalog(pricing as PricingCatalog);
const now = new Date('2026-12-29T12:00:00Z');
const usage = 'model,input,cached,output\nclaude-sonnet-5-6,3M,0,1M';
const report = (answers = {}, text = usage) =>
  billReport(catalog, parseUsage(text), { billed: '', days: '', ...answers }, now);

describe('the result of a bill check', () => {
  // Claude Sonnet 5.6 at $2 and $10 a million: 3 x 2 + 1 x 10 = $16.
  it('says what the bill should have been, and what a month like it costs', () => {
    const { heading, verdict, facts } = report({ days: '10' });
    expect(heading).toContain('this comes to $16');
    expect(facts).toEqual([
      expect.stringContaining('This covers 10 days. At this rate, 30 days come to $48'),
    ]);
    expect(verdict).toBeNull();
  });

  it('compares it with what was charged', () => {
    expect(report({ billed: '$16.10' }).verdict).toContain('The two agree.');
    expect(report({ billed: '20' }).verdict).toContain('$4.00 more than that');
    expect(report({ billed: '10' }).verdict).toContain('$6.00 less than that');
  });

  it('says so when it can price nothing', () => {
    expect(report({}, 'model,input,output\nmine,1M,0').facts[0]).toContain('None of these models');
  });
});

const ctx: RenderContext = {
  siteUrl: 'https://example.com',
  basePath: '/',
  cssPath: '/assets/pages.test.css',
  generatedAt: '2026-12-29T00:00:00Z',
  apiUrl: 'https://api.example.com',
  hashInline: () => 'stub',
};
const pageHtml = () => renderBillCheckPage('/assets/bill.js', '2026-12-29', ctx);

describe('the page around the frame', () => {
  it('holds nothing that takes or shows what a visitor types', () => {
    const page = pageHtml().slice(pageHtml().indexOf('<main'), pageHtml().indexOf('</main>'));
    expect(page).toContain('id="bc-frame"');
    expect(page).not.toMatch(/<(input|textarea|select|form)\b|bc-result/);
  });

  it('seals the frame, and lets it connect to nothing', () => {
    // Clarity records inside any frame it can open. `allow-same-origin` would open this one.
    expect(FRAME_SANDBOX.split(' ').sort()).toEqual(['allow-forms', 'allow-scripts']);
    document.head.innerHTML =
      '<link rel="stylesheet" href="https://example.com/assets/pages.css"><link rel="stylesheet" href="https://elsewhere.example/x.css">';
    document.documentElement.dataset.theme = 'dark';
    const html = frameDocument(document, 'https://example.com', '/', '/assets/frame.js');
    const inner = new DOMParser().parseFromString(html, 'text/html');
    const policy = inner.querySelector('meta[http-equiv]')!.getAttribute('content')!;
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("form-action 'none'");
    expect(policy).not.toMatch(/connect-src|img-src|frame-src|unsafe|\*/);
    expect(
      [...inner.querySelectorAll('script, link')].map(
        (el) => el.getAttribute('src') ?? el.getAttribute('href'),
      ),
    ).toEqual(['https://example.com/assets/pages.css', 'https://example.com/assets/frame.js']);
    expect(inner.documentElement.dataset.theme).toBe('dark');
    document.head.innerHTML = '';
    delete document.documentElement.dataset.theme;
  });

  it('listens to its own frame alone, and takes nothing from it but a height', async () => {
    document.body.innerHTML = /<main[\s\S]*<\/main>/.exec(pageHtml())![0];
    const prices = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', prices);
    initBillCheck();
    const frame = document.querySelector('iframe')!;
    expect(frame.title).toBe('Bill checker');
    const from = (source: Window | null, data: unknown) =>
      window.dispatchEvent(new MessageEvent('message', { source, data }));
    from(window, { bill: 'height', height: 900 });
    expect(frame.style.height).toBe('');
    from(frame.contentWindow, { bill: 'height', height: 900 });
    expect(frame.style.height).toBe('900px');
    from(frame.contentWindow, { bill: 'prices?' });
    expect(document.getElementById('bc-needs-js')).toBeNull();
    expect(prices.mock.calls).toEqual([['/data/pricing.json', { cache: 'no-cache' }]]);
    vi.unstubAllGlobals();
  });
});

describe('the bill checker in its frame', () => {
  const prices = vi.fn(async () => catalog);
  beforeEach(() => {
    prices.mockClear();
    vi.stubGlobal('fetch', vi.fn());
    initBillFrame(document, prices);
  });
  afterEach(() => vi.unstubAllGlobals());

  const result = () => document.getElementById('bc-result')!;
  const submit = (text: string) => {
    (document.getElementById('bc-text') as HTMLTextAreaElement).value = text;
    document.getElementById('bc-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  };

  it('says what is wrong with a file it cannot read, before asking for the prices', async () => {
    submit('day,cost\n2026-12-01,4');
    await vi.waitFor(() => expect(result().textContent).toContain('No model column found'));
    expect(prices).not.toHaveBeenCalled();
  });

  it('checks the example, and fetches nothing', async () => {
    document.getElementById('bc-example')!.click();
    await vi.waitFor(() => expect(result().textContent).toContain('At today’s list prices'));
    expect(fetch).not.toHaveBeenCalled();
    expect(location.search).toBe('');
  });

  it('checks a chosen file without putting it in the box', async () => {
    const input = document.getElementById('bc-file') as HTMLInputElement;
    const file = new File([usage], 'december.csv');
    file.text = async () => usage;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(result().textContent).toContain('this comes to $16'));
    const box = document.getElementById('bc-text') as HTMLTextAreaElement;
    expect(box.value).toBe('');
    expect(box.placeholder).toContain('december.csv');
  });

  it('shows a name from the file as text, never as markup', async () => {
    submit(`${usage}\n<img src=x onerror=alert(1)>,1M,0,1M`);
    await vi.waitFor(() => expect(result().textContent).toContain('<img src=x onerror=alert(1)>'));
    expect(result().querySelector('img')).toBeNull();
  });

  it('says so when the prices could not be loaded, and tries again next time', async () => {
    prices.mockRejectedValueOnce(new Error('offline'));
    submit(usage);
    await vi.waitFor(() => expect(result().textContent).toContain('The prices could not be loaded'));
    submit(usage);
    await vi.waitFor(() => expect(result().textContent).toContain('this comes to $16'));
  });
});
