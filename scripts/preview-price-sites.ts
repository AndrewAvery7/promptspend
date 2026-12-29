/**
 * Writes the unpublished price-sites page as one self-contained HTML file, with
 * the site's own styles inside it, so it can be read before it is approved.
 *
 *   npx tsx scripts/preview-price-sites.ts <file outside the site>
 *
 * Build the site first: the header's styles come out of `dist`.
 * Links to PromptSpend point at the live site, and every link opens in a new tab.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PricingCatalog } from '../src/lib/pricing/types';
import { PAGE_CSS } from '../src/lib/seo/css';
import { renderPriceSitesPage } from '../src/lib/seo/price-sites-page';
import { buildHistory } from './lib/price-history';
import { loadCatalogVersions } from './price-history-git';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://promptspend.com';

const target = process.argv[2];
if (!target) throw new Error('Give the file to write');
const out = resolve(target);
if (out.startsWith(ROOT + sep))
  throw new Error('Write the preview outside the repository, so it cannot be published');

const catalog = JSON.parse(
  await readFile(resolve(ROOT, 'public/data/pricing.json'), 'utf8'),
) as PricingCatalog;
const firstDate = buildHistory(loadCatalogVersions(ROOT, 'HEAD'))[0]!.date;
// Every stylesheet a built page loads, in its own order.
const built = resolve(ROOT, 'dist/cheapest/index.html');
if (!existsSync(built)) throw new Error('Run `npm run build` first');
const sheets = [
  ...(await readFile(built, 'utf8')).matchAll(
    /<link rel="stylesheet"[^>]*href="[^"]*?(assets\/[^"]+\.css)"/g,
  ),
];
const styles = await Promise.all(sheets.map(([, file]) => readFile(resolve(ROOT, 'dist', file!), 'utf8')));
const html = renderPriceSitesPage(
  {
    models: catalog.models.length,
    providers: catalog.providers.length,
    historyFrom: firstDate,
  },
  {
    siteUrl: SITE,
    basePath: '/',
    cssPath: '/pages.css',
    generatedAt: catalog.generatedAt,
    apiUrl: 'https://promptspend.dev',
    hashInline: () => '',
  },
)
  // The preview runs no script at all, so opening it counts no visit.
  .replace(
    /<meta http-equiv="Content-Security-Policy"[^>]*>/,
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${SITE} data:">`,
  )
  .replace(/<link rel="stylesheet"[^>]*>/g, '')
  .replace('</head>', () => `<style>${(styles.length > 0 ? styles : [PAGE_CSS]).join('\n')}</style></head>`)
  .replace(/\b(href|src)="\/(?!\/)/g, `$1="${SITE}/`)
  .replace(/<a (?![^>]*target=)(?=[^>]*href="https:)/g, '<a target="_blank" ');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html);
console.log(`Preview written to ${out}`);
