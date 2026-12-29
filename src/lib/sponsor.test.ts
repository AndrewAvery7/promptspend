import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPONSOR, sponsorProblems, sponsorSlot, type Sponsor } from './sponsor';

const ROOT = resolve(__dirname, '../..');
const acme: Sponsor = {
  name: 'Acme <Tools>',
  line: 'A test sponsor.',
  url: 'https://acme.example/?utm_source=promptspend',
  image: '/sponsors/acme.png',
  from: '2027-01-01',
  until: '2027-01-31',
};
const listed = [{ name: 'OpenAI', pricingUrl: 'https://openai.com/api/pricing' }];

describe('sponsorship is off', () => {
  it('has no sponsor, no page that draws the slot, and no published sponsorship page', () => {
    expect(SPONSOR).toBeNull();
    const callers = (readdirSync(resolve(ROOT, 'src'), { recursive: true }) as string[])
      .map((name) => name.replaceAll('\\', '/'))
      .filter((name) => /\.tsx?$/.test(name) && !/(^|\/)sponsor(\.test)?\.ts$/.test(name))
      .filter((name) => /lib\/sponsor'|sponsorSlot/.test(readFileSync(resolve(ROOT, 'src', name), 'utf8')));
    expect(callers).toEqual([]);
    expect(existsSync(resolve(ROOT, 'src/content/information/sponsorship.md'))).toBe(false);
  });

  it('still says "no ads" and "no sponsors today", which must change in the same release as a sponsor', () => {
    expect(readFileSync(resolve(ROOT, 'src/components/SiteFooter.tsx'), 'utf8')).toMatch(/no ads/);
    expect(readFileSync(resolve(ROOT, 'src/content/information/about.md'), 'utf8')).toContain(
      'There are no sponsors today',
    );
  });
});

describe('the policy a machine can hold', () => {
  it('accepts a sponsor inside the rules', () => {
    expect(sponsorProblems(acme, listed)).toEqual([]);
  });

  it.each([
    ['a listed company by name', { name: 'openai' }],
    ['a listed company by its site', { url: 'https://www.openai.com/x' }],
    ['a picture on somebody else’s server', { image: 'https://acme.example/a.png' }],
    ['a plain http link', { url: 'http://acme.example/' }],
    ['dates the wrong way round', { until: '2026-12-31' }],
  ])('refuses %s', (_, change) => {
    expect(sponsorProblems({ ...acme, ...change }, listed)).toHaveLength(1);
  });

  it('labels the slot in words, marks the link as paid, and loads no script', () => {
    const html = sponsorSlot(acme, '2027-01-15');
    expect(html).toContain('<strong>Sponsor</strong>');
    expect(html).toContain('rel="sponsored noopener"');
    expect(html).toContain('Acme &lt;Tools&gt;');
    expect(html).not.toMatch(/<script|<iframe|<table/);
  });

  it('shows nothing before the first day, after the last, or with no sponsor', () => {
    expect(sponsorSlot(acme, '2026-12-31')).toBe('');
    expect(sponsorSlot(acme, '2027-02-01')).toBe('');
    expect(sponsorSlot(null, '2027-01-15')).toBe('');
  });
});
