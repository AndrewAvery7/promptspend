import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { hasCountryName as mobileHasCountryName } from '../../apps/mobile/src/lib/countries';
import { CountryTag, Flag, countryName, hasCountryName, hasFlag } from './Flag';

/**
 * The rule: every country a listed provider comes from gets a flag and a
 * written-out name, on the website and in the app. New labs arrive through the
 * provider list, so this reads that list directly. A newly listed country fails
 * here until its flag is drawn in Flag.tsx and its name is added to both
 * Flag.tsx and apps/mobile/src/lib/countries.ts. Media-only labs (listed in
 * public/data/images.json or public/data/video.json) are included.
 */
const allowlist = JSON.parse(
  readFileSync(resolve(__dirname, '../../data/models-allowlist.json'), 'utf8'),
) as { providers: { id: string; country: string }[] };

/** The image section keeps its own provider list (public/data/images.json); a
 *  lab listed only for images is held to the same flag rule. */
const images = JSON.parse(readFileSync(resolve(__dirname, '../../public/data/images.json'), 'utf8')) as {
  providers: { id: string; country: string }[];
};

/** The video section's provider list, held to the same rule (Black Forest
 *  Labs, for one, is listed only for video). */
const video = JSON.parse(readFileSync(resolve(__dirname, '../../public/data/video.json'), 'utf8')) as {
  providers: { id: string; country: string }[];
};

const COUNTRIES = [
  ...new Set([...allowlist.providers, ...images.providers, ...video.providers].map((p) => p.country)),
].sort();

describe('country flags', () => {
  it('reads a real provider list', () => {
    expect(COUNTRIES.length).toBeGreaterThan(3);
  });

  it('reads the image section providers too', () => {
    expect(images.providers.length).toBeGreaterThan(0);
    for (const p of images.providers) expect(COUNTRIES).toContain(p.country);
  });

  it('reads the video section providers too', () => {
    expect(video.providers.length).toBeGreaterThan(0);
    for (const p of video.providers) expect(COUNTRIES).toContain(p.country);
  });

  it.each(COUNTRIES)('%s has a drawn flag on the website', (code) => {
    expect(hasFlag(code), `Draw a flag for ${code} in src/components/Flag.tsx`).toBe(true);
    const { container } = render(<Flag country={code} />);
    expect(container.querySelector('svg.flag')).not.toBeNull();
  });

  it.each(COUNTRIES)('%s has a written-out name on the website and in the app', (code) => {
    expect(hasCountryName(code), `Add ${code} to COUNTRY_NAMES in src/components/Flag.tsx`).toBe(true);
    expect(
      mobileHasCountryName(code),
      `Add ${code} to COUNTRY_NAMES in apps/mobile/src/lib/countries.ts`,
    ).toBe(true);
  });

  it('names Japan and South Korea', () => {
    expect(countryName('jp')).toBe('Japan');
    expect(countryName('KR')).toBe('South Korea');
  });

  it('pairs the flag with the code', () => {
    const { container } = render(<CountryTag country="KR" />);
    expect(container.querySelector('.country-tag svg.flag')).not.toBeNull();
    expect(container.textContent).toBe('KR');
  });

  it('draws nothing for an unknown code', () => {
    const { container } = render(<Flag country="ZZ" />);
    expect(container.innerHTML).toBe('');
  });
});
