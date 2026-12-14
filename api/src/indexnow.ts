/**
 * IndexNow key for promptspend.dev, served at `/<key>.txt` so Bing and the
 * rest of the IndexNow pool accept the deploy job's "the hub changed" ping.
 *
 * The same value as the website's key in `scripts/lib/indexnow.ts` (one key,
 * proven on each host separately); `scripts/lib/indexnow.test.ts` fails if the
 * two drift. **Public by design**: it proves control of the host and
 * authorizes nothing else. Added 2026-12 after Ahrefs' audit of the hub listed
 * "changed pages not submitted to IndexNow".
 */
export const INDEXNOW_KEY = '14a148f330e156c29b9b75cdaf341a0e';
