import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertCatalog, type Model } from '../pricing/types';

import {
  againstMaker,
  assertEmbeddings,
  assertHosts,
  embeddingsHtml,
  otherPriceWarnings,
  whereToBuyHtml,
} from './other-prices';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const hosts = read('data/hosts.json');
assertHosts(hosts);
const embeddings = read('data/embeddings.json');
assertEmbeddings(embeddings);
const catalog = read('public/data/pricing.json');
assertCatalog(catalog);
const asOf = new Date('2026-12-30T12:00:00Z');
const later = (days: number) => new Date(asOf.getTime() + days * 86_400_000);
const model = (id: string, input: number, output: number) =>
  ({ id, displayName: id, status: 'current', pricing: { input, output } }) as unknown as Model;
const row = (input: number, output: number) => ({ modelId: 'x', region: 'Global', input, output });

describe('a host against the maker', () => {
  it('says the difference in one figure when input and output agree', () => {
    expect(againstMaker(row(4, 20), [4, 20])).toBe('Same');
    expect(againstMaker(row(4.4, 22), [4, 20])).toBe('+10%');
    // 1.26 / 1.40 and 3.96 / 4.40 are both 0.9.
    expect(againstMaker(row(1.26, 3.96), [1.4, 4.4])).toBe('−10%');
    // 0.80 / 0.50 is 1.6, and 4 / 3 is 1.33.
    expect(againstMaker(row(0.8, 4), [0.5, 3])).toBe('Input +60%, output +33%');
  });
});

describe('where to buy it', () => {
  const opus = model('claude-opus-5-6', 4, 20);

  it('lists each host with its region, price, source and date', () => {
    const html = whereToBuyHtml(opus, 'Anthropic', hosts, asOf);
    expect(html.match(/<tr><td>/g)).toHaveLength(4);
    expect(html).toContain('href="https://aws.amazon.com/bedrock/pricing/"');
    expect(html).toContain('Dec 30, 2026');
    // Said once, though it belongs to one row.
    expect(html.match(/GovCloud/g)).toHaveLength(1);
  });

  it('names the build on every row, and says which one the maker runs', () => {
    const flash = catalog.models.find(({ id }) => id === 'deepseek-deepseek-v4-flash')!;
    const html = whereToBuyHtml(flash, 'DeepSeek', hosts, asOf);
    const rows = html.match(/<tr><td>.*<\/tr>/g)!;
    const current = rows.filter((line) => line.includes('Build 1214, the current one'));
    // 0.24 / 0.30 and 0.96 / 1.20 are both 0.8.
    expect(current).toEqual([expect.stringMatching(/Together AI.*\$0\.24.*\$0\.96.*−20%/)]);
    expect(rows.filter((line) => line.includes('Build 1017.'))).toHaveLength(rows.length - 1);
    expect(html).toContain('itself now runs build 1214');
    // Half of $0.30 and of $1.20.
    expect(html).toMatch(/DeepSeek&rsquo;s peak price.*\$0\.15 and \$0\.60 off-peak/);
  });

  it('refuses a list where only some of a model’s rows name a build', () => {
    const copy = structuredClone(hosts);
    const row = copy.hosts.flatMap(({ rows }) => rows).find(({ build }) => build === '1017')!;
    delete row.build;
    expect(() => assertHosts(copy)).toThrow('needs a build on every row');
  });

  it('shows nothing once the maker’s price has moved, or the reading is too old', () => {
    expect(whereToBuyHtml(model('claude-opus-5-6', 3, 15), 'Anthropic', hosts, asOf)).toBe('');
    expect(whereToBuyHtml(opus, 'Anthropic', hosts, later(91))).toBe('');
    expect(whereToBuyHtml(model('no-hosts', 4, 20), 'Anthropic', hosts, asOf)).toBe('');
  });

  it('tells the build when somebody should read the pages again', () => {
    const text = otherPriceWarnings(hosts, embeddings, catalog, later(60)).join('\n');
    expect(text).toContain('Amazon Bedrock prices: last read 60 days ago');
    expect(text).toContain('embedding prices: last read 61 days ago');
  });
});

describe('what indexing costs', () => {
  it('prices ten million tokens, cheapest first', () => {
    const html = embeddingsHtml(embeddings, asOf);
    // text-embedding-3-large: 10 x $0.13 = $1.30.
    expect(html).toMatch(
      /text-embedding-3-large<\/a><\/td><td>OpenAI<\/td><td class="num">\$0\.13<\/td><td class="num">\$1\.30/,
    );
    expect(html.indexOf('text-embedding-3-small')).toBeLessThan(html.indexOf('voyage-4-large'));
    expect(embeddingsHtml(embeddings, later(91))).toBe('');
  });
});
