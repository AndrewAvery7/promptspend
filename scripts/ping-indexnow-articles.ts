/**
 * Tell IndexNow about the articles, image pages and video pages a deploy just
 * published or revised.
 *
 * `ping-indexnow.ts` runs when text prices move. It never hears about an
 * article, and an image or video price can change without it, so those pages
 * used to reach Bing only when its crawler next read the sitemap. This closes
 * that gap: deploy.yml saves the live sitemaps below before it publishes, and
 * once the new build is confirmed live this submits every page that is new, or
 * whose `lastmod` moved.
 *
 * Comparing with what the site was serving, not with the previous commit, is
 * deliberate. Queued deploys collapse to the newest, so a commit diff would
 * miss a page whose own deploy was skipped.
 *
 *   npx tsx scripts/ping-indexnow-articles.ts <folder of sitemaps saved before the deploy> [--dry-run]
 *
 * Bing, Yandex, Seznam and Naver read IndexNow. Google does not.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { submitUrls } from './lib/indexnow';

const SITE = 'https://promptspend.com';
/** The sitemaps this step answers for. deploy.yml saves the same three. */
export const SITEMAPS = ['sitemap-writing.xml', 'sitemap-images.xml', 'sitemap-video.xml'] as const;

/** Each page in a sitemap with its `lastmod` ('' when it has none). */
export function sitemapEntries(xml: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [, block = ''] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/.exec(block)?.[1];
    if (loc) entries.set(loc, /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/.exec(block)?.[1] ?? '');
  }
  return entries;
}

/**
 * New and revised pages. An unreadable "before" returns nothing: treating it as
 * empty would resubmit every page.
 */
export function changedPages(before: string, after: string): string[] {
  const previous = sitemapEntries(before);
  if (previous.size === 0) return [];
  return [...sitemapEntries(after)]
    .filter(([url, lastmod]) => previous.get(url) !== lastmod)
    .map(([url]) => url);
}

/** The same for articles, plus the index that lists them, which is in another sitemap. */
export function changedArticles(before: string, after: string): string[] {
  const changed = changedPages(before, after);
  return changed.length === 0 ? [] : [`${SITE}/writing/`, ...changed];
}

async function main(): Promise<void> {
  const folder = process.argv.slice(2).find((argument) => !argument.startsWith('--'));
  if (!folder) throw new Error('Pass the folder of sitemaps saved before the deploy.');

  const urls: string[] = [];
  for (const name of SITEMAPS) {
    const before = readFileSync(join(folder, name), 'utf8');
    if (sitemapEntries(before).size === 0) {
      console.log(
        `::warning::IndexNow: the ${name} saved before the deploy lists no pages; nothing submitted from it.`,
      );
      continue;
    }
    const response = await fetch(`${SITE}/${name}?t=${Date.now()}`);
    if (!response.ok) throw new Error(`${name} answered HTTP ${response.status}`);
    const changed = name === 'sitemap-writing.xml' ? changedArticles : changedPages;
    urls.push(...changed(before, await response.text()));
  }
  if (urls.length === 0) {
    console.log('No article, image page or video page changed in this deploy. Nothing to submit.');
    return;
  }
  for (const url of urls) console.log(`  ${url}`);
  if (process.argv.includes('--dry-run')) {
    console.log('--dry-run: nothing submitted.');
    return;
  }

  const result = await submitUrls(new URL(SITE).host, urls);
  if (result.status !== 200 && result.status !== 202) {
    throw new Error(`IndexNow returned HTTP ${result.status}: ${result.body}`);
  }
  console.log(`IndexNow accepted ${result.submitted} URL(s) (HTTP ${result.status}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((cause: unknown) => {
    // Red on purpose: this job runs after the site is live, so it cannot block
    // a deploy, and a quiet warning is how the original gap went unnoticed.
    console.error(`::error title=IndexNow::${cause instanceof Error ? cause.message : String(cause)}`);
    process.exitCode = 1;
  });
}
