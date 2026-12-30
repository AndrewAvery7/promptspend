/**
 * Last week's additions, ready for the Monday LinkedIn post through Briopost.
 *
 *   npx tsx scripts/weekly-additions.ts --out <folder> [--today YYYY-MM-DD]
 *
 * Text models only: the site build adds the week's image and video models to
 * the published post (scripts/build-pages.ts).
 *
 * Reads docs/pricing-changelog.md and public/data/pricing.json as they are in
 * this checkout, so run it after `git pull` on main. Writes, into <folder>:
 *   weekly-additions.json  the week, the models, and the caption
 *   weekly-additions.png   the 1200x1500 image (4:5, LinkedIn's portrait size), or
 *   weekly-additions.gif   a looping animation of several such pages, when one is not enough
 * and prints the JSON. With no additions it writes the JSON (models: []) and no
 * image, and exits 0: a quiet week posts nothing.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PricingCatalog } from '../src/lib/pricing/types';
import { caption, renderWeeklyImage, weeklyAdditions } from './lib/weekly-additions';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

/** Today's date where the run happens, not in UTC: a Monday-morning run in the US is still Monday. */
function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

async function main(): Promise<void> {
  const out = argValue('--out');
  if (!out) throw new Error('--out <folder> is required');
  const today = argValue('--today') ?? localToday();
  const week = weeklyAdditions({
    today,
    changelog: await readFile(resolve(ROOT, 'docs/pricing-changelog.md'), 'utf8'),
    catalog: JSON.parse(await readFile(resolve(ROOT, 'public/data/pricing.json'), 'utf8')) as PricingCatalog,
  });
  await mkdir(out, { recursive: true });
  const render = week.models.length > 0 ? renderWeeklyImage(week) : null;
  const image = render ? resolve(out, `weekly-additions.${render.format}`) : null;
  const result = {
    ...week,
    caption: week.models.length > 0 ? caption(week) : null,
    image,
    imageFormat: render?.format ?? null,
  };
  if (render && image) await writeFile(image, render.bytes);
  await writeFile(resolve(out, 'weekly-additions.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
