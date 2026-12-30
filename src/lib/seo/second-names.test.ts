import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Catalog } from '../pricing/catalog';
import type { Model, PricingCatalog } from '../pricing/types';
import { secondNameNote } from './second-names';

const row = (id: string, displayName: string, aliasOf?: string): Model =>
  ({ id, displayName, ...(aliasOf ? { aliasOf } : {}) }) as Model;

describe('why the price file has more rows than the pages count models', () => {
  it('says nothing when every row is a model of its own', () => {
    expect(secondNameNote([row('a', 'A')], 'The file')).toBe('');
  });

  it('names the second name and the model it stands for', () => {
    expect(secondNameNote([row('a', 'Model A'), row('a-latest', 'A latest', 'a')], 'The file')).toBe(
      'The file has 1 more row, because a-latest is a second name for Model A. We count that model once.',
    );
  });

  it('lists several', () => {
    const models = [row('a', 'A'), row('b', 'B'), row('a2', 'x', 'a'), row('b2', 'x', 'b')];
    expect(secondNameNote(models, 'The file')).toBe(
      'The file has 2 more rows, because a2 is a second name for A and b2 is a second name for B. We count each of those models once.',
    );
  });

  it('accounts for every row of the real price file', () => {
    const file = JSON.parse(
      readFileSync(resolve(__dirname, '../../../public/data/pricing.json'), 'utf8'),
    ) as PricingCatalog;
    const extra = file.models.length - new Catalog(file).primaryModels.length;
    const note = secondNameNote(file.models, 'The file');
    expect(note === '' ? 0 : Number(/has (\d+) more/.exec(note)![1])).toBe(extra);
  });
});
