/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { loadAlertMediaModels } from '@/data/alertMediaModels';
import { loadMobileImageCatalog } from '@/data/imageCatalog';
import { loadMobileVideoCatalog } from '@/data/videoCatalog';

jest.mock('@/data/imageCatalog', () => ({ loadMobileImageCatalog: jest.fn() }));
jest.mock('@/data/videoCatalog', () => ({ loadMobileVideoCatalog: jest.fn() }));

const shipped = (file: string) =>
  JSON.parse(readFileSync(resolve(__dirname, '../../../../../public/data', file), 'utf8'));
const images = shipped('images.json');
const video = shipped('video.json');

const result = (catalog: unknown) => ({
  catalog,
  source: 'network',
  refreshedAt: new Date(),
  warning: null,
});

beforeEach(() => {
  jest.mocked(loadMobileImageCatalog).mockResolvedValue(result(images) as never);
  jest.mocked(loadMobileVideoCatalog).mockResolvedValue(result(video) as never);
});

test('offers every image and video model by name, vendor and country, and no price', async () => {
  const { models, missing } = await loadAlertMediaModels();
  expect(missing).toEqual([]);
  expect(models).toHaveLength(images.models.length + video.models.length);
  for (const model of models) {
    expect(Object.keys(model).sort()).toEqual(['country', 'id', 'kind', 'name', 'retired', 'vendor']);
    expect(model.vendor).not.toBe('');
    expect(model.country).toMatch(/^[A-Z]{2}$/);
  }
  expect(models.find((model) => model.id === 'google-nano-banana')?.kind).toBe('image');
  expect(models.find((model) => model.id === 'google-veo-3')).toMatchObject({ kind: 'video', retired: true });
});

test('one list that cannot be read is named, and the other is still offered', async () => {
  jest.mocked(loadMobileVideoCatalog).mockRejectedValue(new Error('offline'));
  const { models, missing } = await loadAlertMediaModels();
  expect(missing).toEqual(['video']);
  expect(models).toHaveLength(images.models.length);
});
