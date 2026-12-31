/**
 * The image and video models an alert can follow: names only, never a price.
 *
 * The one app file that opens both catalogs, through their own loaders, and it
 * hands on nothing but an id, a name, a vendor and a country, so no image or
 * video price can reach the text screens the alert list sits among
 * (`imageNoMixing-test.ts` and `videoNoMixing-test.ts` hold that).
 */
import { loadMobileImageCatalog } from './imageCatalog';
import { loadMobileVideoCatalog } from './videoCatalog';

export interface AlertMediaModel {
  id: string;
  name: string;
  vendor: string;
  country: string;
  kind: 'image' | 'video';
  retired: boolean;
}

export interface AlertMediaModels {
  models: AlertMediaModel[];
  /** The lists that could not be read, so the picker can say so. */
  missing: AlertMediaModel['kind'][];
}

interface NamesOnly {
  providers: readonly { id: string; name: string; country: string }[];
  models: readonly { id: string; displayName: string; providerId: string; status: string }[];
}

function names(kind: AlertMediaModel['kind'], { providers, models }: NamesOnly): AlertMediaModel[] {
  const vendors = new Map(providers.map((provider) => [provider.id, provider]));
  return models.map((model) => ({
    id: model.id,
    name: model.displayName,
    vendor: vendors.get(model.providerId)?.name ?? '',
    country: vendors.get(model.providerId)?.country ?? '',
    kind,
    retired: model.status === 'deprecated',
  }));
}

/** Both lists. One that cannot be read is named; the other is still offered. */
export async function loadAlertMediaModels(): Promise<AlertMediaModels> {
  const read = async (kind: AlertMediaModel['kind'], load: () => Promise<{ catalog: NamesOnly }>) => {
    try {
      return { kind, models: names(kind, (await load()).catalog) };
    } catch {
      return { kind, models: null };
    }
  };
  const lists = await Promise.all([
    read('image', loadMobileImageCatalog),
    read('video', loadMobileVideoCatalog),
  ]);
  return {
    models: lists.flatMap((list) => list.models ?? []),
    missing: lists.filter((list) => list.models === null).map((list) => list.kind),
  };
}
