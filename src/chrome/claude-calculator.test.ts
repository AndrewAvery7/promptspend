import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertCatalog } from '@/lib/pricing/types';
import { claudeCalculatorInput } from '@/lib/seo/claude-calculator-page';
import { buildPages } from '@/lib/seo/pages';
import { renderClaudeCalculatorPage } from '@/lib/seo/render';
import { countOf, initClaudeCalculator } from './claude-calculator';

const raw: unknown = JSON.parse(readFileSync('public/data/pricing.json', 'utf8'));
assertCatalog(raw);
const input = claudeCalculatorInput(buildPages(raw, { asOf: new Date(raw.generatedAt) }));
const html = renderClaudeCalculatorPage(input, {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.test.css',
  generatedAt: raw.generatedAt,
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'stub',
});
const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));

const text = (id: string) => document.getElementById(id)!.textContent;
function set(id: string, value: string): void {
  const el = document.getElementById(id) as HTMLInputElement;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
function open(): void {
  document.body.innerHTML = main;
  initClaudeCalculator();
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('countOf', () => {
  it('reads whole counts and treats anything else as zero', () => {
    expect(countOf('1500')).toBe(1500);
    expect(countOf('12.6')).toBe(13);
    expect(countOf('')).toBe(0);
    expect(countOf('-5')).toBe(0);
    expect(countOf('many')).toBe(0);
  });
});

describe('the Claude calculator on the page the build writes', () => {
  it('lists the Claude models and opens on the newest Sonnet', () => {
    expect(input.models.length).toBeGreaterThan(5);
    expect(input.models.every((m) => m.name.startsWith('Claude '))).toBe(true);
    expect(input.selected?.name).toContain('Sonnet');
  });

  it('opens on the figures the build already drew', () => {
    document.body.innerHTML = main;
    const ids = ['cc-total', 'cc-monthly', 'cc-cost-input', 'cc-cost-output'];
    const drawn = ids.map(text);
    initClaudeCalculator();
    expect(ids.map(text)).toEqual(drawn);
    expect(document.getElementById('cc-needs-js')).toBeNull();
  });

  it('redraws the answer and every row as a number changes', () => {
    open();
    set('cc-input', '1000000');
    set('cc-output', '0');
    set('cc-requests', '1');
    expect(text('cc-cost-output')).toBe('$0');
    expect(text('cc-total')).toBe(`$${input.selected!.pricing.input.toFixed(2)}`);
    set('cc-input', '0');
    expect(text('cc-total')).toBe('$0');
    const rows = [...document.querySelectorAll('.cc-row-one')];
    expect(rows.every((cell) => cell.textContent === '$0')).toBe(true);
  });

  it('says which rate is missing instead of guessing a total', () => {
    // Fixed rates, so the test holds when the catalog fills its gaps.
    document.body.innerHTML = main;
    const option = (document.getElementById('cc-model') as HTMLSelectElement).selectedOptions[0]!;
    option.dataset.pricing = JSON.stringify({ input: 8, output: 40 });
    initClaudeCalculator();
    set('cc-write', '100');
    expect(text('cc-total')).toBe('No rate listed');
    expect(text('cc-note')).toContain('5-minute cache write rate');
  });

  it('fills the input count from pasted text and calls it an estimate', () => {
    vi.useFakeTimers();
    open();
    set('cc-text', 'a'.repeat(3600));
    vi.advanceTimersByTime(200);
    const tokens = Number((document.getElementById('cc-input') as HTMLInputElement).value);
    // The page opens on a Claude 4.7-or-later model: about 3.3 characters per token for plain text.
    expect(tokens).toBeGreaterThan(1040);
    expect(tokens).toBeLessThan(1150);
    expect(text('cc-tokens')).toContain('an estimate, read as plain text');
  });
});
