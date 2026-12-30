import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pricing from '../../public/data/pricing.json';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { renderBillCheckPage } from '@/lib/seo/bill-check-page';
import type { RenderContext } from '@/lib/seo/render';
import { parseUsage } from '@/lib/usage/parse';
import { billReport } from '@/lib/usage/report';
import { answer } from '@/lib/usage/worker';
import { initBillCheck } from './bill-check';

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

describe('the bill checker page', () => {
  beforeEach(() => {
    const ctx: RenderContext = {
      siteUrl: 'https://example.com',
      basePath: '/',
      cssPath: '/assets/pages.test.css',
      generatedAt: '2026-12-29T00:00:00Z',
      apiUrl: 'https://api.example.com',
      hashInline: () => 'stub',
    };
    document.body.innerHTML = /<main[\s\S]*<\/main>/.exec(
      renderBillCheckPage('/assets/bill.js', '2026-12-29', ctx),
    )![0];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(pricing))),
    );
    initBillCheck(document, answer);
  });
  afterEach(() => vi.unstubAllGlobals());

  const result = () => document.getElementById('bc-result')!;
  const submit = (text: string) => {
    (document.getElementById('bc-text') as HTMLTextAreaElement).value = text;
    document.getElementById('bc-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  };

  it('says what is wrong with a file it cannot read, before fetching anything', async () => {
    submit('day,cost\n2026-12-01,4');
    await vi.waitFor(() => expect(result().textContent).toContain('No model column found'));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('checks the example, and fetches the prices alone', async () => {
    expect(document.getElementById('bc-form')!.hidden).toBe(false);
    expect(document.getElementById('bc-needs-js')).toBeNull();
    document.getElementById('bc-example')!.click();
    await vi.waitFor(() => expect(result().textContent).toContain('At today’s list prices'));
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual(['/data/pricing.json']);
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
});
