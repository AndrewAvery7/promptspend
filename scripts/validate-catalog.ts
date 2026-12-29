/**
 * Guard rail for CI: the published catalog must always satisfy the schema the
 * app expects, including after a hand-edit or a merged pull request.
 */
import { readdir, readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateCatalog, type PricingCatalog } from '../src/lib/pricing/types';
import { validateSpecialties } from '../src/lib/pricing/specialty';
import type { SyncStatus } from '../src/lib/pricing/health';
import { catalogHash } from './lib/diff';
import { displayNameProblem } from './lib/feed-guard';
import { validateImageSection } from './lib/image-catalog';
import { validateVideoSection } from './lib/video-catalog';
import { releasedAppProblems, type ReleasedValidators } from './lib/released-apps';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG_PATH = resolve(ROOT, 'public/data/pricing.json');
const STATUS_PATH = resolve(ROOT, 'public/data/sync-status.json');

const catalog = JSON.parse(await readFile(CATALOG_PATH, 'utf8')) as PricingCatalog;
// validateSpecialties is the publishing pipeline's strict check for
// specialized models; installed apps run validateCatalog alone.
// The name rule is the pipeline's alone too, for the same reason.
const errors = [
  ...validateCatalog(catalog),
  ...validateSpecialties(catalog),
  ...catalog.models.flatMap((model) => {
    const why = displayNameProblem(model.displayName);
    return why === undefined ? [] : [`${model.id}: display name ${why}`];
  }),
];

if (errors.length > 0) {
  console.error(`✗ ${CATALOG_PATH} is invalid:`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

/**
 * A price cannot change on a day nobody checked it.
 *
 * `lastVerified` is the day we last read the vendor's own page; `lastChanged`
 * is the day the published rate moved. A row where the second is later than
 * the first is not a judgement call about freshness — it is a contradiction,
 * and it says the number moved after the last time anyone looked at it.
 *
 * Twelve rows shipped in exactly that state, because nothing here was checking.
 * The schema validator cannot catch it: both fields are individually valid
 * dates, and only their relationship is impossible.
 */
const contradictory = catalog.models
  .filter((model) => {
    const { lastChanged, lastVerified } = model.provenance;
    return lastChanged !== undefined && lastChanged > lastVerified;
  })
  .map(
    (model) =>
      `${model.id}: changed ${model.provenance.lastChanged} but last verified ${model.provenance.lastVerified}`,
  );

if (contradictory.length > 0) {
  console.error(`✗ ${contradictory.length} model(s) claim a price change after the last verification:`);
  for (const problem of contradictory) console.error(`  - ${problem}`);
  process.exit(1);
}

/** The catalog and health manifest are a public pair. Validate their shared
 * fields together so a manual edit, interrupted workflow or future refactor
 * cannot leave consumers reading health claims about different bytes. */
const status = JSON.parse(await readFile(STATUS_PATH, 'utf8')) as SyncStatus;
const expectedStatus = {
  modelCount: catalog.models.length,
  flaggedCount: catalog.models.filter((model) => model.provenance.needsReview).length,
  staleCount: catalog.models.filter((model) => model.provenance.stale).length,
  catalogHash: catalogHash(catalog),
  pricesLastChanged:
    catalog.models
      .map((model) => model.provenance.lastChanged)
      .filter((date): date is string => typeof date === 'string')
      .sort()
      .at(-1) ?? null,
};
const statusMismatches = (Object.keys(expectedStatus) as Array<keyof typeof expectedStatus>).flatMap(
  (field) =>
    status[field] === expectedStatus[field]
      ? []
      : [
          `sync-status.${field} is ${String(status[field])}; catalog requires ${String(expectedStatus[field])}`,
        ],
);
if (status.succeededAt !== catalog.generatedAt) {
  statusMismatches.push(
    `sync-status.succeededAt is ${String(status.succeededAt)}; catalog generatedAt is ${catalog.generatedAt}`,
  );
}
if (statusMismatches.length > 0) {
  console.error('✗ public/data/sync-status.json does not describe public/data/pricing.json:');
  for (const problem of statusMismatches) console.error(`  - ${problem}`);
  process.exit(1);
}

const flagged = catalog.models.filter((model) => model.provenance.needsReview).length;
console.log(
  `✓ catalog valid — ${catalog.models.length} models, ${catalog.providers.length} providers, ` +
    `${flagged} flagged for review, generated ${catalog.generatedAt}`,
);
console.log('✓ sync status describes the exact published catalog');

/**
 * The README badges have to agree with the catalog that was just validated.
 *
 * These two move on their own: the daily sync adds and retires models without
 * anyone editing the README, so a hand-written count is wrong the first morning
 * a provider ships something. Three separate numbers in this repository had
 * already gone stale that way — the test total, the bundle size, and these.
 * The sync updates these derived claims before validation. This independent
 * check makes a missing replacement or a future README redesign fail closed.
 */
const primary = catalog.models.filter((model) => model.aliasOf === undefined).length;
const readme = await readFile(resolve(ROOT, 'README.md'), 'utf8');

const badges: [label: string, pattern: RegExp, actual: number][] = [
  ['models', /badge\/models-(\d+)-/, primary],
  ['models alt text', /alt="(\d+) models tracked"/, primary],
  ['providers', /badge\/providers-(\d+)-/, catalog.providers.length],
  ['providers alt text', /alt="(\d+) providers"/, catalog.providers.length],
];

const stale = badges.flatMap(([label, pattern, actual]) => {
  const claimed = pattern.exec(readme)?.[1];
  if (claimed === undefined) return [`the README has no ${label} badge`];
  return Number(claimed) === actual ? [] : [`README says ${claimed} ${label}, the catalog has ${actual}`];
});

if (stale.length > 0) {
  for (const problem of stale) console.error(`✗ ${problem}`);
  process.exit(1);
}
console.log(`✓ README badges — ${primary} models, ${catalog.providers.length} providers`);

/**
 * The image catalog is a separate file with its own validator and its own
 * fingerprint. It is checked after the text catalog, and nothing above reads
 * it: `catalogHash` is computed from pricing.json alone, so adding or
 * repricing an image model never changes the text catalog's hash.
 */
const imageFile = JSON.parse(await readFile(resolve(ROOT, 'public/data/images.json'), 'utf8'));
const imageProblems = validateImageSection(imageFile, catalog);
if (imageProblems.errors.length > 0) {
  console.error('✗ public/data/images.json is invalid:');
  for (const problem of imageProblems.errors) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(imageProblems.summary);

/**
 * The video catalog: a third file, with its own validator and fingerprint.
 * Its ids may not reuse a text or an image id, and a lab it shares with
 * either section must carry the same name and country.
 */
const videoFile = JSON.parse(await readFile(resolve(ROOT, 'public/data/video.json'), 'utf8'));
const videoProblems = validateVideoSection(videoFile, catalog, {
  section: 'images',
  models: imageFile.models,
  providers: imageFile.providers,
});
if (videoProblems.errors.length > 0) {
  console.error('✗ public/data/video.json is invalid:');
  for (const problem of videoProblems.errors) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(videoProblems.summary);

/**
 * The same files, read by the apps already on people's phones.
 *
 * A released app keeps the validator it shipped with, and one value it does
 * not know hides every price in it until its owner updates. So each release
 * leaves a copy of its validators in apps/mobile/store/validators
 * (record-store-build.mjs writes it), and a file any of them refuses is not
 * published at /data/. A change they cannot read goes to a new address, such
 * as /data/v3/, with the app that understands it.
 */
const VALIDATORS = resolve(ROOT, 'apps/mobile/store/validators');
for (const version of (await readdir(VALIDATORS)).sort()) {
  const load = async (path: string) =>
    (await import(pathToFileURL(resolve(VALIDATORS, version, path)).href)) as Record<string, never>;
  const released: ReleasedValidators = {
    pricing: (await load('pricing/types.ts')).validateCatalog!,
    images: (await load('images/types.ts')).validateImageCatalog!,
    video: (await load('video/types.ts')).validateVideoCatalog!,
  };
  const problems = releasedAppProblems(released, { pricing: catalog, images: imageFile, video: videoFile });
  if (problems.length > 0) {
    console.error(`✗ the released app ${version} cannot read the new price files:`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`✓ the released app ${version} reads all three price files`);
}
