import { describe, expect, it } from 'vitest';
import { videoPageKind, videoPageProblems } from './video-seo';

const crumbs = { '@type': 'BreadcrumbList' };
const perSecond = (name: string, unitText = 'second', unitCode = 'SEC') => ({
  '@type': 'Offer',
  name,
  priceSpecification: {
    '@type': 'UnitPriceSpecification',
    referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode, unitText },
  },
});

describe('video page SEO rules', () => {
  it('tells the video pages apart by path', () => {
    expect(videoPageKind('/video/')).toBe('index');
    expect(videoPageKind('/video/compare/')).toBe('compare-index');
    expect(videoPageKind('/video/google-veo-3-1/')).toBe('model');
    expect(videoPageKind('/video/compare/a-vs-b/')).toBe('comparison');
    expect(videoPageKind('/images/x/')).toBeNull();
    expect(videoPageKind('/models/gpt-5/')).toBeNull();
  });

  it('passes a model page priced per second', () => {
    const graph = [crumbs, { '@type': 'Product', offers: [perSecond('One second of video at 720p')] }];
    expect(videoPageProblems('/video/x-y/', { title: 'Y cost per second', description: 'd', graph })).toEqual(
      [],
    );
  });

  it('fails a model page with an offer per token or per image, or with tokens in its title', () => {
    const graph = [
      crumbs,
      { '@type': 'Product', offers: [perSecond('Output', 'tokens'), perSecond('A clip', 'image', 'C62')] },
    ];
    const problems = videoPageProblems('/video/x-y/', {
      title: 'Y per 1M tokens',
      description: 'd',
      graph,
    }).join('\n');
    expect(problems).toMatch(/not priced per second: Output/);
    expect(problems).toMatch(/not priced per second: A clip/);
    expect(problems).toMatch(/tokens in its title/);
  });

  it('fails structured data that quotes a per-token rate', () => {
    const graph = [crumbs, { '@type': 'FAQPage', text: '$12 per 1M tokens' }];
    expect(videoPageProblems('/video/compare/a-vs-b/', { title: 't', description: 'd', graph })).toEqual([
      '/video/compare/a-vs-b/ states a per-token price in its structured data',
    ]);
  });

  it('fails a page with no breadcrumbs and a list page with no ItemList', () => {
    expect(videoPageProblems('/video/', { title: 't', description: 'd', graph: [] })).toEqual([
      '/video/ has no BreadcrumbList',
      '/video/ has no CollectionPage with an ItemList',
    ]);
  });
});
