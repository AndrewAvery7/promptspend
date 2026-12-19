import { afterEach, describe, expect, it } from 'vitest';
import { estimateImages } from '@/lib/images/estimate';
import { FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED, fixtureImageCatalog } from '@/lib/images/test-fixtures';
import { imageEstimator } from '@/lib/seo/image-pages';
import type { RenderContext } from '@/lib/seo/render';
import { readInputs, rowElement, wire } from './image-estimator';

const CTX: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.test.css',
  generatedAt: '2026-12-19T02:00:00.000Z',
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'stub',
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('readInputs', () => {
  it('turns form text into safe whole numbers and known options', () => {
    expect(readInputs({ count: '2500', size: '2K', quality: 'high', refs: '3' })).toEqual({
      imagesPerMonth: 2500,
      size: '2K',
      quality: 'high',
      inputImagesPerImage: 3,
    });
    expect(readInputs({ count: '-4', size: '9K', quality: 'ultra', refs: '99' })).toEqual({
      imagesPerMonth: 0,
      size: '1K',
      quality: 'standard',
      inputImagesPerImage: 16,
    });
    expect(readInputs({ count: '', size: '', quality: '', refs: 'x' }).imagesPerMonth).toBe(0);
  });
});

describe('rowElement', () => {
  it('prints a model name as text, never as markup', () => {
    const hostile = { ...FIXTURE_PER_IMAGE, displayName: '<img src=x onerror=alert(1)>' };
    const [row] = estimateImages([hostile], {
      imagesPerMonth: 10,
      size: '1K',
      quality: 'low',
      inputImagesPerImage: 0,
    });
    const tr = rowElement(row!, '/images/x/');
    expect(tr.querySelector('img')).toBeNull();
    expect(tr.querySelector('a')!.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(tr.cells[1]!.textContent).toBe('$0.04');
    expect(tr.cells[2]!.textContent).toBe('$0.40');
  });
});

describe('wire', () => {
  it('redraws the table as the inputs change', () => {
    const catalog = fixtureImageCatalog();
    document.body.innerHTML = imageEstimator(
      CTX,
      catalog,
      [FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED],
      'Estimate',
    );
    const section = document.querySelector<HTMLElement>('section.ie')!;
    wire(section, catalog, '/');

    expect(section.querySelector('.ie-needs-js')!.hasAttribute('hidden')).toBe(true);
    const rows = () =>
      [...section.querySelectorAll('.ie-table tbody tr')].map((tr) => tr.getAttribute('data-model'));
    expect(rows()).toEqual(['xai-grok-imagine-image-2-0', 'google-nano-banana-2']);

    const size = section.querySelector<HTMLSelectElement>('.ie-size')!;
    size.value = '4K';
    size.dispatchEvent(new Event('change'));
    // Grok lists no 4K price, so it drops to the bottom with no figure.
    expect(rows()).toEqual(['google-nano-banana-2', 'xai-grok-imagine-image-2-0']);
    expect(section.querySelector('tr[data-model="xai-grok-imagine-image-2-0"] td.num')!.textContent).toBe(
      '—',
    );

    const slot = section.querySelector<HTMLSelectElement>('.ie-model[data-slot="1"]')!;
    slot.value = '';
    slot.dispatchEvent(new Event('change'));
    expect(rows()).toEqual(['xai-grok-imagine-image-2-0']);
  });
});
