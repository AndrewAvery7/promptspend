/**
 * Keeps the two review issues equal to what is actually waiting for a person.
 * Run by sync-pricing.yml after the day's data is published. The rules are in
 * scripts/lib/review-inbox.ts.
 *
 *   npx tsx scripts/review-inbox.ts --dry-run   # print, touch no issue
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCheckReport } from '../src/lib/free-tiers/check';
import { assertFreeTiers } from '../src/lib/free-tiers/types';
import type { ImageCatalog } from '../src/lib/images/types';
import type { PricingCatalog } from '../src/lib/pricing/types';
import type { VideoCatalog } from '../src/lib/video/types';
import { findOpen, syncIssue } from './lib/github-issues';
import { FREE_TIER_ISSUE, freeTierInbox, PRICING_ISSUE, pricingInbox } from './lib/review-inbox';
import type { VendorCheckReport } from './lib/vendor-check';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function read<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(resolve(ROOT, path), 'utf8')) as T;
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const today = new Date().toISOString().slice(0, 10);

  syncIssue(
    pricingInbox({
      models: (await read<PricingCatalog>('public/data/pricing.json')).models,
      vendorCheck: await read<VendorCheckReport>('public/data/vendor-check.json'),
      media: [
        { section: 'images', rows: (await read<ImageCatalog>('public/data/images.json')).models },
        { section: 'video', rows: (await read<VideoCatalog>('public/data/video.json')).models },
      ],
      openBody: findOpen(PRICING_ISSUE)?.body,
      today,
    }),
    { dryRun },
  );

  const facts: unknown = await read('data/free-tiers.json');
  assertFreeTiers(facts);
  const checks = parseCheckReport(await read('public/data/free-tier-check.json')).facts;
  syncIssue(
    freeTierInbox({
      missing: Object.values(facts.providers)
        .flatMap((record) => record.facts)
        .filter((fact) => checks[fact.id]?.status === 'missing')
        .map((fact) => ({
          id: fact.id,
          url: fact.readUrl ?? fact.url,
          quote: fact.quote,
          ...(checks[fact.id]!.changedOn ? { changedOn: checks[fact.id]!.changedOn } : {}),
        })),
      openBody: findOpen(FREE_TIER_ISSUE)?.body,
      today,
    }),
    { dryRun },
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
