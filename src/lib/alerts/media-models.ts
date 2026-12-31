/**
 * The image and video models an alert can follow: names only, never a price.
 *
 * Read when somebody opens the picker, so nobody else downloads the two files.
 */
export interface MediaModelName {
  id: string;
  name: string;
  vendor: string;
  country: string;
  kind: 'image' | 'video';
  retired: boolean;
}

interface NamesOnly {
  providers: { id: string; name: string; country: string }[];
  models: { id: string; displayName: string; providerId: string; status: string }[];
}

const FILES = [
  ['image', 'images.json'],
  ['video', 'video.json'],
] as const;

export async function loadMediaModels(baseUrl: string): Promise<MediaModelName[]> {
  const lists = await Promise.all(
    FILES.map(async ([kind, file]) => {
      const response = await fetch(`${baseUrl}data/${file}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { providers, models } = (await response.json()) as NamesOnly;
      const vendors = new Map(providers.map((p) => [p.id, p]));
      return models.map((m) => ({
        id: m.id,
        name: m.displayName,
        vendor: vendors.get(m.providerId)?.name ?? '',
        country: vendors.get(m.providerId)?.country ?? '',
        kind,
        retired: m.status === 'deprecated',
      }));
    }),
  );
  return lists.flat();
}
