import { Catalog } from '@/lib/pricing/catalog';

/** The models a shared link asked for, as this calculator can show them. */
export interface LinkModels {
  modelIds: string[];
  /** Plain sentences on what the link named that could not be kept. Empty when nothing was lost. */
  removed: string[];
}

/**
 * Turn a link's model ids into ones that can be priced.
 *
 * A second name for a model (`gpt-5.6`) becomes the model itself. Anything else
 * that cannot be shown is left out and said out loud: a colleague comparing a
 * different set of models than the sender saw has to know it.
 */
export function modelsFromLink(catalog: Catalog, ids: readonly string[]): LinkModels {
  const modelIds: string[] = [];
  const retired: string[] = [];
  const unknown: string[] = [];
  for (const id of ids) {
    const named = catalog.get(id);
    const model = named?.aliasOf === undefined ? named : catalog.get(named.aliasOf);
    if (!model) unknown.push(id);
    else if (!Catalog.isSelectable(model)) retired.push(model.displayName);
    else if (!modelIds.includes(model.id)) modelIds.push(model.id);
  }

  const removed: string[] = [];
  const say = (names: string[], one: string, many: string): void => {
    if (names.length === 0) return;
    const list = new Intl.ListFormat('en-US').format([...new Set(names)]);
    removed.push(`This link included ${list}, which ${names.length === 1 ? one : many}.`);
  };
  say(retired, 'has been retired. It was removed', 'have been retired. They were removed');
  say(unknown, 'is not in our price list. It was removed', 'are not in our price list. They were removed');
  if (removed.length > 0 && modelIds.length === 0) {
    removed.push('None of its models are left, so the usual starting models are shown instead.');
  }
  return { modelIds, removed };
}
