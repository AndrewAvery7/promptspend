import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PricingCatalog } from '@/lib/pricing/types';
import { ROUTE_PREFIXES, firstSegment, writtenFormsOf, prefixesInCatalog } from './vendor-ids';

const catalog = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../public/data/pricing.json'), 'utf8'),
) as PricingCatalog;

describe('firstSegment', () => {
  it('splits on the first hyphen', () => {
    expect(firstSegment('gemini-gemini-2.5-flash')).toBe('gemini');
    expect(firstSegment('gpt-5.6')).toBe('gpt');
  });

  it('returns the whole id when there is no hyphen', () => {
    expect(firstSegment('o3')).toBe('o3');
  });
});

describe('writtenFormsOf', () => {
  it('strips a routing prefix but keeps the catalog id too', () => {
    expect(writtenFormsOf('gemini-gemini-2.5-flash')).toEqual([
      'gemini-gemini-2.5-flash',
      'gemini-2.5-flash',
    ]);
    expect(writtenFormsOf('xai-grok-4.5')).toEqual(['xai-grok-4.5', 'grok-4.5']);
    expect(writtenFormsOf('zai-glm-5')).toEqual(['zai-glm-5', 'glm-5']);
  });

  it('leaves vendor-native ids alone', () => {
    expect(writtenFormsOf('gpt-5.6')).toEqual(['gpt-5.6']);
    expect(writtenFormsOf('claude-sonnet-5')).toEqual(['claude-sonnet-5']);
    expect(writtenFormsOf('o3')).toEqual(['o3']);
    // A Bedrock id, whose first segment is `amazon.nova` and not a prefix.
    expect(writtenFormsOf('amazon.nova-2-lite-v1-0')).toEqual(['amazon.nova-2-lite-v1-0']);
  });
});

describe('catalog prefix coverage', () => {
  /**
   * The guard that keeps this file from going stale invisibly.
   *
   * A capture rule that strips a routing prefix the extension does not know
   * would leave its models scanned for under their catalog id only, which is
   * not what anyone writes, so they would silently never appear in the editor.
   * Every other first segment is the vendor's own id and needs no entry, which
   * is what lets a model captured under a new product name work on day one.
   */
  it('strips every routing prefix the capture rules use', () => {
    const rules = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../../data/models-allowlist.json'), 'utf8'),
    ) as {
      families: { stripPrefix?: string }[];
      makers?: { stripPrefixes?: string[] }[];
    };
    const stripped = [
      ...rules.families.map((family) => family.stripPrefix),
      ...(rules.makers ?? []).flatMap((maker) => maker.stripPrefixes ?? []),
    ].filter((prefix): prefix is string => typeof prefix === 'string');
    // A one-word `vendor/` prefix becomes `vendor-` in a catalog id. Two-word
    // ones (`azure_ai/`, `xiaomi_mimo/`) and dotted Bedrock ids are left
    // alone on purpose: stripping one word of them writes a form nobody types.
    const routes = new Set(
      stripped.filter((prefix) => /^[a-z]+\/$/.test(prefix)).map((prefix) => prefix.slice(0, -1)),
    );
    const unknown = [...routes].filter((prefix) => !ROUTE_PREFIXES.has(prefix));
    expect(
      unknown,
      `Routing prefixes the extension does not strip: ${unknown.join(', ')}.\n` +
        `Add each to ROUTE_PREFIXES in vscode/src/vendor-ids.ts.`,
    ).toEqual([]);
  });

  it('is not listing routing prefixes that no longer exist', () => {
    // Keeps the list honest in the other direction. A prefix listed here but
    // absent from the catalog is dead weight that hides what is really covered.
    const seen = prefixesInCatalog(catalog.models.map((m) => m.id));
    const orphaned = [...ROUTE_PREFIXES].filter((p) => !seen.has(p));
    expect(orphaned, `Prefixes listed but absent from the catalog: ${orphaned.join(', ')}`).toEqual([]);
  });

  it('leaves a prefix it has never seen alone, so a new vendor id still matches', () => {
    expect(writtenFormsOf('global.amazon.ergo-1.0')).toEqual(['global.amazon.ergo-1.0']);
    expect(writtenFormsOf('newlab.model-1')).toEqual(['newlab.model-1']);
  });
});
