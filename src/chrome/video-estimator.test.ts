import { afterEach, describe, expect, it } from 'vitest';
import { estimateVideo } from '@/lib/video/estimate';
import { FIXTURE_PER_SECOND, FIXTURE_WITH_SOUND, fixtureVideoCatalog } from '@/lib/video/test-fixtures';
import { videoEstimator } from '@/lib/seo/video-pages';
import type { RenderContext } from '@/lib/seo/render';
import { readInputs, rowElement, wire } from './video-estimator';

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
    expect(
      readInputs({ clips: '250', seconds: '10', resolution: '1080p', sound: 'off', input: '4' }),
    ).toEqual({
      clipsPerMonth: 250,
      secondsPerClip: 10,
      resolution: '1080p',
      sound: 'off',
      inputSecondsPerClip: 4,
    });
    expect(readInputs({ clips: '-4', seconds: '9999', resolution: '8K', sound: 'loud', input: 'x' })).toEqual(
      {
        clipsPerMonth: 0,
        secondsPerClip: 600,
        resolution: '720p',
        sound: 'on',
        inputSecondsPerClip: 0,
      },
    );
  });
});

describe('rowElement', () => {
  it('prints a model name as text, never as markup', () => {
    const hostile = { ...FIXTURE_PER_SECOND, displayName: '<img src=x onerror=alert(1)>' };
    const [row] = estimateVideo([hostile], {
      clipsPerMonth: 10,
      secondsPerClip: 5,
      resolution: '480p',
      sound: 'on',
      inputSecondsPerClip: 0,
    });
    const tr = rowElement(row!, '/video/x/');
    expect(tr.querySelector('img')).toBeNull();
    expect(tr.querySelector('a')!.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(tr.cells[1]!.textContent).toBe('$0.08');
    expect(tr.cells[2]!.textContent).toBe('$0.40');
    expect(tr.cells[3]!.textContent).toBe('$4.00');
  });
});

describe('wire', () => {
  it('redraws the table as the inputs change', () => {
    const catalog = fixtureVideoCatalog();
    document.body.innerHTML = videoEstimator(
      CTX,
      catalog,
      [FIXTURE_PER_SECOND, FIXTURE_WITH_SOUND],
      'Estimate',
    );
    const section = document.querySelector<HTMLElement>('section.ve')!;
    wire(section, catalog, '/');

    expect(section.querySelector('.ve-needs-js')!.hasAttribute('hidden')).toBe(true);
    const rows = () =>
      [...section.querySelectorAll('.ve-table tbody tr')].map((tr) => tr.getAttribute('data-model'));
    expect(rows()).toEqual(['google-veo-3-1-fast', 'xai-grok-imagine-video-1-5']);

    const resolution = section.querySelector<HTMLSelectElement>('.ve-resolution')!;
    resolution.value = '4K';
    resolution.dispatchEvent(new Event('change'));
    // Grok lists no 4K price, so it drops to the bottom with no figure.
    expect(rows()).toEqual(['google-veo-3-1-fast', 'xai-grok-imagine-video-1-5']);
    expect(section.querySelector('tr[data-model="xai-grok-imagine-video-1-5"] td.num')!.textContent).toBe(
      '—',
    );

    resolution.value = '480p';
    resolution.dispatchEvent(new Event('change'));
    // Now Veo has no price, so Grok leads.
    expect(rows()).toEqual(['xai-grok-imagine-video-1-5', 'google-veo-3-1-fast']);

    const slot = section.querySelector<HTMLSelectElement>('.ve-model[data-slot="1"]')!;
    slot.value = '';
    slot.dispatchEvent(new Event('change'));
    expect(rows()).toEqual(['xai-grok-imagine-video-1-5']);
  });
});
