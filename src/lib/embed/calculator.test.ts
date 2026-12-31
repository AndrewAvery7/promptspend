import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatListPrice, formatMoney } from '../engine/format';
import { priceModel } from '../engine/cost';
import { decodeScenario } from '../url/scenario';
import { assertCatalog, type PricingCatalog } from '../pricing/types';
import { EMBED_SANDBOX, EMBED_SCRIPT, embedCalculatorHtml, embedPolicy } from './calculator';

const catalog: unknown = JSON.parse(readFileSync('public/data/pricing.json', 'utf8'));
assertCatalog(catalog);
const AS_OF = new Date(`${catalog.generatedAt.slice(0, 10)}T12:00:00Z`);
const html = embedCalculatorHtml(catalog, AS_OF, 'https://promptspend.com');

/** Runs the published document as a browser would, at an address ending in `query`. */
function open(query = ''): void {
  const page = new DOMParser().parseFromString(html, 'text/html');
  document.body.innerHTML = page.body.innerHTML;
  document.documentElement.removeAttribute('data-theme');
  window.history.replaceState(null, '', `/embed/calculator/${query}`);
  new Function(EMBED_SCRIPT)();
}
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const bills = (): string[] => [...el('bills').querySelectorAll('b')].map((b) => b.textContent!);

const flat = catalog.models.find(
  (m) =>
    m.status === 'current' && !m.aliasOf && !m.pricing.longContext && !m.pricing.intro && m.pricing.input > 0,
)!;

describe('the calculator other sites can frame', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('gives the same bill as the site for the same workload', () => {
    open();
    const model = el<HTMLSelectElement>('model');
    for (const id of [...model.options].map((option) => option.value))
      for (const [input, output, requests] of [
        [1_000, 500, 1_000],
        [200_000, 7, 3],
      ] as const) {
        model.value = id;
        el<HTMLInputElement>('input').value = String(input);
        el<HTMLInputElement>('output').value = String(output);
        el<HTMLInputElement>('requests').value = String(requests);
        el('fields').dispatchEvent(new Event('input'));
        const scenario = decodeScenario(new URL(el<HTMLAnchorElement>('full').href).search);
        const site = priceModel(
          catalog.models.find((m) => m.id === id)!,
          scenario,
          scenario,
          {
            asOf: AS_OF,
          },
        );
        expect(`${id} ${bills()[0]}`).toBe(`${id} ${formatMoney(site.scaled.perMonth)} a month`);
      }
    expect(model.options.length).toBeGreaterThan(50);
  });

  it('charges a price already announced from the day it starts', () => {
    const from = new Date(AS_OF.getTime() + 86_400_000).toISOString().slice(0, 10);
    const pricing = { ...flat.pricing, scheduled: { from, input: flat.pricing.input * 2 } };
    const changed = { ...catalog, models: [{ ...flat, pricing }] } as PricingCatalog;
    const input = (day: Date): unknown =>
      JSON.parse(
        new DOMParser()
          .parseFromString(embedCalculatorHtml(changed, day, 'https://promptspend.com'), 'text/html')
          .getElementById('prices')!.textContent!,
      ).models[0].input;
    expect(input(AS_OF)).toBe(flat.pricing.input);
    expect(input(new Date(`${from}T00:00:00Z`))).toBe(flat.pricing.input * 2);
  });

  it('says what it counted when that is not what was typed', () => {
    open('?input=1000');
    expect(el('note').textContent).toBe('');
    el<HTMLInputElement>('input').value = '300000';
    el<HTMLInputElement>('requests').value = '1.5';
    el('fields').dispatchEvent(new Event('input'));
    expect(el('note').textContent).toBe('Counted as 200,000 input tokens, 2 requests a day.');
  });

  it('prints money and prices as the site does', () => {
    const inside = new Function(
      `${EMBED_SCRIPT.slice(EMBED_SCRIPT.indexOf('function money'), EMBED_SCRIPT.indexOf('function count'))};return [money,price]`,
    ) as () => [(v: number) => string, (v: number) => string];
    const [money, price] = inside();
    for (const value of [0, 0.0000071, 0.004, 0.0123, 0.5, 1, 9.999, 45, 99.996, 100, 999.6, 12_345.6])
      expect(money(value)).toBe(formatMoney(value));
    for (const value of [0.02, 0.075, 0.1, 0.0375, 1.25, 2, 2.5, 75])
      expect(price(value)).toBe(formatListPrice(value));
  });

  it('takes its starting figures from the address and hands them to the full calculator', () => {
    open(`?model=${flat.id}&input=2000&output=300&requests=50&theme=dark`);
    expect(el<HTMLInputElement>('input').value).toBe('2000');
    expect(document.documentElement.dataset.theme).toBe('dark');
    const link = el<HTMLAnchorElement>('full');
    expect(link.href).toContain(`https://promptspend.com/?m=${flat.id}&sys=0&usr=2000&out=300&t=1&cpd=50`);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    expect(link.textContent).toMatch(/^Prices from PromptSpend, checked [A-Z][a-z]{2} \d+, 20\d\d$/);
  });

  it('ignores an address it cannot use, and never shows its text', () => {
    open('?model=<img src=x onerror=alert(1)>&input=-5&output=1e99&requests=abc&theme="><script>');
    expect(document.body.innerHTML).not.toContain('onerror');
    expect(el<HTMLInputElement>('input').value).toBe('0');
    expect(el<HTMLInputElement>('output').value).toBe('200000');
    expect(el<HTMLInputElement>('requests').value).toBe('0');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(bills()).toEqual(['$0 a month']);
  });

  it('has nothing in it worth tricking a visitor into', () => {
    const page = new DOMParser().parseFromString(html, 'text/html');
    expect(page.querySelectorAll('form, iframe, button, img, link, object, [onclick]')).toHaveLength(0);
    expect(page.querySelectorAll('input:not([type="number"])')).toHaveLength(0);
    expect(page.querySelectorAll('script[src]')).toHaveLength(0);
    const links = [...page.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://promptspend.com/']);
    expect(EMBED_SCRIPT).not.toMatch(
      /fetch|XMLHttp|sendBeacon|WebSocket|cookie|Storage|indexedDB|postMessage|parent|top\b|opener|innerHTML|eval|window\.open/,
    );
  });

  it('makes no request while it is used', () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    open();
    el<HTMLInputElement>('input').value = '5000';
    el('fields').dispatchEvent(new Event('input', { bubbles: true }));
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it('may be framed and may do nothing else', () => {
    const policy = embedPolicy('sha256-a', 'sha256-b');
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain('frame-ancestors *');
    expect(policy).not.toMatch(/unsafe|connect-src|https?:/);
    expect(EMBED_SANDBOX).not.toMatch(/same-origin|forms|top-navigation|modals|downloads/);
  });
});
