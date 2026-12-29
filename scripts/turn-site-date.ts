/**
 * Just after midnight UTC: has a promotion ended since the pages were priced?
 *
 * If so, records the day in `data/site-date.json`, and
 * `.github/workflows/turn-site-date.yml` rebuilds the pages from the prices
 * already on file. It fetches nothing and never touches the catalog, so no
 * price changes and no subscriber is told anything here: the daily alert check
 * announces an ended promotion, as before. See scripts/lib/site-date.ts.
 *
 *   npx tsx scripts/turn-site-date.ts                       the workflow's run
 *   npx tsx scripts/turn-site-date.ts --dry-run --now 2027-01-01T00:05:00Z
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { assertCatalog } from '@/lib/pricing/types';
import { SITE_DATE_FILE, dayToTurnTo, siteDate } from './lib/site-date';

const at = process.argv.indexOf('--now');
const now = at === -1 ? new Date() : new Date(process.argv[at + 1] ?? '');
if (Number.isNaN(now.getTime())) throw new Error('--now needs a time, such as 2027-01-01T00:05:00Z.');

const catalog: unknown = JSON.parse(readFileSync('public/data/pricing.json', 'utf8'));
assertCatalog(catalog);
const pricedOn = siteDate(catalog);
const day = dayToTurnTo(catalog.models, pricedOn, now);

if (day === null) {
  console.log(`No promotion has ended since the pages were priced (${pricedOn.toISOString()}).`);
} else {
  const names = catalog.models
    .filter((model) => dayToTurnTo([model], pricedOn, now) !== null)
    .map((model) => model.displayName);
  console.log(`Regular prices apply from ${day}: ${names.join(', ')}.`);
  if (!process.argv.includes('--dry-run')) {
    writeFileSync(SITE_DATE_FILE, `${JSON.stringify({ pricesAsOf: day }, null, 2)}\n`);
  }
}
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `day=${day ?? ''}\n`);
