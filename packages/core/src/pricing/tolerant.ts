import { validateImageCatalog, type ImageCatalog } from '../images/types';
import { validateVideoCatalog, type VideoCatalog } from '../video/types';
import { validateCatalog, type PricingCatalog } from './types';

/**
 * Reading a price file the way an app already on someone's phone has to.
 *
 * `validateCatalog` is all or nothing, which is right for the pipeline: a bad
 * row must never be published. It is wrong for an installed app, where one
 * unfamiliar value on one new model would hide every price until the owner
 * updates from the store. Here a model that does not validate is left out and
 * counted, and the rest are used. Each model is still held to every rule, so
 * nothing unreadable is ever shown as a price.
 *
 * The file is refused outright when its own shape is wrong (a new schema
 * version, no date) or when more than a tenth of its models are unreadable:
 * by then the format has changed and what remains is not a fair picture.
 */
export const MAX_SKIPPED_SHARE = 0.1;

export interface TolerantRead<C> {
  catalog: C;
  /** The ids that were left out, in file order. */
  skipped: string[];
}

interface Row {
  id: string;
  providerId: string;
  aliasOf?: string;
}

function read<C>(value: unknown, validate: (value: unknown) => string[], name: string): TolerantRead<C> {
  const problems = validate(value);
  const refuse = () => new Error(`Invalid ${name}:\n- ${problems.slice(0, 20).join('\n- ')}`);
  const file = (value ?? {}) as { models?: unknown; providers?: unknown };
  if (!Array.isArray(file.models) || !Array.isArray(file.providers)) throw refuse();
  const rows = file.models as (Row | null)[];
  const providers = new Map<unknown, unknown>();
  for (const provider of file.providers as ({ id?: unknown } | null)[]) {
    if (provider && !providers.has(provider.id)) providers.set(provider.id, provider);
  }

  // When something is wrong, each model is judged in a file of its own with
  // only its own provider, so a bad provider takes its models with it and a
  // bad file takes everything.
  const kept = new Map<string, Row>();
  for (const row of rows) {
    if (problems.length > 0) {
      if (row === null || typeof row !== 'object' || kept.has(row.id)) continue;
      const alone = { ...row };
      delete alone.aliasOf;
      if (validate({ ...file, providers: [providers.get(row.providerId)], models: [alone] }).length > 0)
        continue;
    }
    kept.set(row!.id, row!);
  }
  // An alias is only as good as the model it finally points at. The validator
  // does not follow chains, so two aliases naming each other get this far.
  for (const row of [...kept.values()]) {
    const seen = new Set<string>();
    let at: Row | undefined = row;
    while (at?.aliasOf !== undefined && !seen.has(at.id)) {
      seen.add(at.id);
      at = kept.get(at.aliasOf);
    }
    if (at === undefined || at.aliasOf !== undefined) {
      problems.push(`${row.id}: aliasOf never reaches a model`);
      kept.delete(row.id);
    }
  }
  if (problems.length === 0) return { catalog: value as C, skipped: [] };

  const models = [...kept.values()];
  const skipped = rows
    .filter((row) => row === null || kept.get(row.id) !== row)
    .map((row) => String(row?.id ?? '(no id)'));
  if (models.length === 0 || skipped.length > rows.length * MAX_SKIPPED_SHARE) throw refuse();
  const used = new Set(models.map((model) => model.providerId));
  const catalog = {
    ...file,
    models,
    providers: [...providers.entries()].filter(([id]) => used.has(id as string)).map(([, item]) => item),
  };
  if (validate(catalog).length > 0) throw refuse();
  return { catalog: catalog as C, skipped };
}

export const readPricingCatalog = (value: unknown) =>
  read<PricingCatalog>(value, validateCatalog, 'pricing catalog');
export const readImageCatalog = (value: unknown) =>
  read<ImageCatalog>(value, validateImageCatalog, 'image catalog');
export const readVideoCatalog = (value: unknown) =>
  read<VideoCatalog>(value, validateVideoCatalog, 'video catalog');
