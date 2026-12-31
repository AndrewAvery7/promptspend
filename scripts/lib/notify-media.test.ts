import { describe, expect, it } from 'vitest';
import {
  FIXTURE_PER_IMAGE,
  FIXTURE_TOKEN_BILLED,
  fixtureImageCatalog,
} from '../../src/lib/images/test-fixtures';
import type { ImageModel } from '../../src/lib/images/types';
import { FIXTURE_WITH_SOUND, fixtureVideoCatalog } from '../../src/lib/video/test-fixtures';
import { validateChangeSet, describeChange } from '../../worker/src/changes';
import { buildMediaChanges, mediaNotYetLive } from './notify-media';

const times = { before: new Date('2027-01-04T13:00:00Z'), after: new Date('2027-01-05T13:00:00Z') };
const image = (...models: ImageModel[]) => ({ image: fixtureImageCatalog(models) });
const vendorCut: ImageModel = {
  ...FIXTURE_PER_IMAGE,
  prices: FIXTURE_PER_IMAGE.prices.map((p) => ({ ...p, usd: p.usd / 2 })),
  provenance: { ...FIXTURE_PER_IMAGE.provenance, lastChanged: '2027-01-05' },
};
const accepted = (changes: ReturnType<typeof buildMediaChanges>) =>
  validateChangeSet({ eventId: 'prices-0123456789', generatedAt: times.after.toISOString(), changes });

describe('image and video news for subscribers', () => {
  it('says nothing when nothing moved, or when a price file is new altogether', () => {
    expect(buildMediaChanges(image(FIXTURE_PER_IMAGE), image(FIXTURE_PER_IMAGE), times)).toEqual([]);
    expect(buildMediaChanges({}, image(FIXTURE_PER_IMAGE), times)).toEqual([]);
  });

  it('tells a cut once for the model, with every rate that moved, and the Worker accepts it', () => {
    const changes = buildMediaChanges(image(FIXTURE_PER_IMAGE), image(vendorCut), times);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.media!.moves).toHaveLength(FIXTURE_PER_IMAGE.prices.length);
    expect(changes[0]!.media!.correction).toBeUndefined();
    expect(accepted(changes)).toEqual([]);
    expect(describeChange(changes[0]!)).toContain('$0.04 → $0.02 per image');
  });

  it('marks our own correction, an addition, a retirement and a promotion as what they are', () => {
    const corrected = { ...vendorCut, provenance: FIXTURE_PER_IMAGE.provenance };
    const all = [
      ...buildMediaChanges(image(FIXTURE_PER_IMAGE), image(corrected, FIXTURE_TOKEN_BILLED), times),
      ...buildMediaChanges(
        { video: fixtureVideoCatalog([FIXTURE_WITH_SOUND]) },
        {
          video: fixtureVideoCatalog([
            { ...FIXTURE_WITH_SOUND, status: 'deprecated', shutdownDate: '2027-03-15' },
          ]),
        },
        times,
      ),
      ...buildMediaChanges(
        image(FIXTURE_PER_IMAGE),
        image({ ...FIXTURE_PER_IMAGE, intro: { factor: 0.75, until: '2027-01-31' } }),
        times,
      ),
    ];
    expect(all.map((c) => c.kind)).toEqual(['added', 'price', 'removed', 'promotion']);
    expect(all[1]!.media!.correction).toBe(true);
    expect(all[2]!.media).toMatchObject({ departure: 'retired', shutdownDate: '2027-03-15' });
    expect(all[3]).toMatchObject({
      promotion: { event: 'started', until: '2027-01-31' },
      media: { off: 25 },
    });
    expect(accepted(all)).toEqual([]);
  });

  it('waits until the site shows the announced price', () => {
    const before = image(FIXTURE_PER_IMAGE);
    const after = image(vendorCut);
    const changes = buildMediaChanges(before, after, times);
    expect(mediaNotYetLive(changes, after, before)).toEqual([FIXTURE_PER_IMAGE.displayName]);
    expect(mediaNotYetLive(changes, after, after)).toEqual([]);
  });
});
