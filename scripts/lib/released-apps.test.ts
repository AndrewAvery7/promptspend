import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { releasedAppProblems, type ReleasedValidators } from './released-apps';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as { models: object[] };
const files = {
  pricing: read('public/data/pricing.json'),
  images: read('public/data/images.json'),
  video: read('public/data/video.json'),
};
const versions = readdirSync('apps/mobile/store/validators');

async function validators(version: string): Promise<ReleasedValidators> {
  const load = async (path: string) =>
    (await import(/* @vite-ignore */ resolve('apps/mobile/store/validators', version, path))) as Record<
      string,
      ReleasedValidators['pricing']
    >;
  return {
    pricing: (await load('pricing/types.ts')).validateCatalog!,
    images: (await load('images/types.ts')).validateImageCatalog!,
    video: (await load('video/types.ts')).validateVideoCatalog!,
  };
}

describe('price files as released apps read them', () => {
  it('keeps the validators of a released app', () => {
    expect(versions).toContain('0.2.6');
  });

  it.each(versions)('%s reads the files published today', async (version) => {
    expect(releasedAppProblems(await validators(version), files)).toEqual([]);
  });

  it.each(['pricing', 'images', 'video'] as const)(
    'one value 0.2.6 does not know in %s stops the publish',
    async (name) => {
      const changed = {
        ...files[name],
        models: files[name].models.map((model, index) =>
          index === 0 ? { ...model, status: 'a-status-from-the-future' } : model,
        ),
      };
      const problems = releasedAppProblems(await validators('0.2.6'), { ...files, [name]: changed });
      expect(problems.length).toBeGreaterThan(0);
      expect(problems.every((problem) => problem.startsWith(`${name}.json: `))).toBe(true);
    },
  );
});
