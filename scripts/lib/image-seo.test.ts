import { describe, expect, it } from 'vitest';
import { imagePageKind, imagePageProblems } from './image-seo';

const crumbs = { '@type': 'BreadcrumbList' };
const perImage = (name: string, unitText = 'image') => ({
  '@type': 'Offer',
  name,
  priceSpecification: {
    '@type': 'UnitPriceSpecification',
    referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'C62', unitText },
  },
});

describe('image page SEO rules', () => {
  it('tells the image pages apart by path', () => {
    expect(imagePageKind('/images/')).toBe('index');
    expect(imagePageKind('/images/compare/')).toBe('compare-index');
    expect(imagePageKind('/images/google-nano-banana-2/')).toBe('model');
    expect(imagePageKind('/images/compare/a-vs-b/')).toBe('comparison');
    expect(imagePageKind('/models/gpt-5/')).toBeNull();
  });

  it('passes a model page priced per image', () => {
    const graph = [crumbs, { '@type': 'Product', offers: [perImage('One 1K image')] }];
    expect(
      imagePageProblems('/images/x-y/', { title: 'Y price per image', description: 'd', graph }),
    ).toEqual([]);
  });

  it('fails a model page with an offer per token, or with tokens in its title', () => {
    const graph = [crumbs, { '@type': 'Product', offers: [perImage('Output', 'tokens')] }];
    const problems = imagePageProblems('/images/x-y/', { title: 'Y per 1M tokens', description: 'd', graph });
    expect(problems.join('\n')).toMatch(/not priced per image/);
    expect(problems.join('\n')).toMatch(/tokens in its title/);
  });

  it('fails a page with no breadcrumbs and a list page with no ItemList', () => {
    const problems = imagePageProblems('/images/', { title: 't', description: 'd', graph: [] });
    expect(problems).toEqual([
      '/images/ has no BreadcrumbList',
      '/images/ has no CollectionPage with an ItemList',
    ]);
  });

  it('allows saying a vendor bills by tokens, but not quoting a per-token rate', () => {
    const graph = (text: string) => [
      crumbs,
      { '@type': 'Product', offers: [perImage('One image')] },
      { '@type': 'FAQPage', mainEntity: [{ name: 'q', acceptedAnswer: { text } }] },
    ];
    const page = (text: string) => ({ title: 't', description: 'd', graph: graph(text) });
    expect(
      imagePageProblems('/images/x-y/', page('Google bills it by the image tokens it produces.')),
    ).toEqual([]);
    expect(imagePageProblems('/images/x-y/', page('$30 per 1M tokens of output.')).join('\n')).toMatch(
      /per-token price/,
    );
  });

  it('ignores pages outside the image section', () => {
    expect(
      imagePageProblems('/models/gpt-5/', { title: 'per 1M tokens', description: '', graph: [] }),
    ).toEqual([]);
  });
});
