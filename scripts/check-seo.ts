/**
 * Assert the built site is discoverable, shareable and internally consistent.
 *
 * Every check here covers something that fails *invisibly*. A canonical tag
 * pointing at the wrong host, a relative `og:image`, a `sitemap.xml` naming a
 * domain the site has moved away from, an internal link to a directory that was
 * never written — none of them break a page, none of them show up in a browser,
 * and all of them quietly cost search traffic. The built artifact is checked
 * rather than the source that produces it, because the whole point is that
 * these are generated.
 *
 *   npm run build && npm run check:seo
 */
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PricingCatalog } from '../src/lib/pricing/types';
import { INDEXNOW_KEY_FILE } from './lib/indexnow';
import { PRICE_SITES_PATH, PUBLISH_PRICE_SITES } from '../src/lib/seo/price-sites-page';
import { readLedger } from './lib/page-ledger';
import { buildSitePages } from './lib/site-pages';
import { pageTypeProblems, UNTYPED_FILES } from './lib/page-types';
import { imagePageProblems } from './lib/image-seo';
import { videoPageProblems } from './lib/video-seo';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');

/** Same defaulting as the build: an unset Actions variable arrives as `""`. */
const basePath = (process.env.BASE_PATH ?? '').trim() || '/promptspend/';

/** Social-preview crawlers do not resolve relative URLs. */
function absolute(value: string | undefined): boolean {
  return typeof value === 'string' && /^https:\/\/[^/]+\//.test(value);
}

/** The same escaping the page renderer applies to text, so markup can be matched to what is visible. */
function escapeForHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );
}

function attr(html: string, pattern: RegExp): string | undefined {
  return pattern.exec(html)?.[1];
}

/** The longest meta description Ahrefs accepts; Google cuts near the same place. */
const MAX_DESCRIPTION = 160;

/** Length as a reader or crawler counts it: `&#39;` is one character, not five. */
function shownLength(text: string): number {
  return text.replace(/&(?:#\d+|#x[\da-f]+|[a-z]+);/gi, '-').length;
}

/** Every generated `index.html` under dist, as site-relative paths. */
async function findPages(dir = DIST, prefix = '/'): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === 'assets' || entry.name === 'data') continue;
      found.push(...(await findPages(join(dir, entry.name), `${prefix}${entry.name}/`)));
    } else if (entry.name === 'index.html' && prefix !== '/') {
      found.push(prefix);
    }
  }
  return found.sort();
}

/** Every `.html` file under dist (except built assets), relative to it, with forward slashes. */
async function findHtmlFiles(dir = DIST, prefix = ''): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === 'assets') continue;
      found.push(...(await findHtmlFiles(join(dir, entry.name), `${prefix}${entry.name}/`)));
    } else if (entry.name.endsWith('.html')) {
      found.push(`${prefix}${entry.name}`);
    }
  }
  return found.sort();
}

/**
 * Utility routes such as the shared-estimate handoff deliberately opt out of
 * search indexing. They are part of the built artifact, but they are not SEO
 * landing pages and therefore must not be required to carry unique search
 * metadata or appear in the sitemap.
 */
async function isNoIndexPage(path: string): Promise<boolean> {
  const html = await readFile(resolve(DIST, `${path.slice(1)}index.html`), 'utf8');
  const match = /<meta\s+(?:name="robots"\s+content="([^"]*)"|content="([^"]*)"\s+name="robots")/.exec(html);
  const robots = match?.[1] ?? match?.[2] ?? '';
  return (robots ?? '').split(',').some((directive) => directive.trim().toLowerCase() === 'noindex');
}

/**
 * Does this href point at something that exists in the artifact?
 *
 * The generated pages link to each other by path, and a directory that was
 * never written produces a 404 nothing else in the build would notice — the
 * page renders perfectly, the link is just dead.
 */
function resolvesInDist(href: string): boolean {
  const path = href.split('#')[0]!.split('?')[0]!;
  if (!path.startsWith(basePath)) return true; // not ours to check
  const relative = path.slice(basePath.length);
  const target = relative === '' || relative.endsWith('/') ? `${relative}index.html` : relative;
  return existsSync(resolve(DIST, target));
}

interface PageReport {
  path: string;
  title: string;
  description: string;
  /** Where each of this page's internal links goes, as site paths. */
  links: string[];
}

/** An internal link as a path on the site (`/models/x/`), or null if it leaves the site. */
function sitePath(href: string): string | null {
  const path = href.split('#')[0]!.split('?')[0]!;
  if (!path.startsWith(basePath)) return null;
  return `/${path.slice(basePath.length)}`;
}

/**
 * The addresses a sitemap lists, following an index into its files.
 *
 * `sitemap.xml` is an index over one file per kind of page (see
 * src/lib/seo/sitemap.ts). A file the index names that is not in the build is
 * a problem of its own, because Search Console would report it as unreadable.
 */
async function sitemapLocs(file: string, problems: string[], followIndex = true): Promise<string[]> {
  const xml = await readFile(file, 'utf8');
  const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]!);
  if (!xml.includes('<sitemapindex')) return locs;
  if (!followIndex) {
    problems.push('a sitemap file inside the index is itself an index');
    return [];
  }
  const out: string[] = [];
  for (const loc of locs) {
    const path = sitePath(new URL(loc).pathname);
    const child = path === null ? null : resolve(DIST, path.slice(1));
    if (child === null || !existsSync(child)) {
      problems.push(`sitemap.xml names ${loc}, which is not in the build`);
      continue;
    }
    out.push(...(await sitemapLocs(child, problems, false)));
  }
  return out;
}

async function checkGeneratedPage(path: string, problems: string[]): Promise<PageReport> {
  const html = await readFile(resolve(DIST, `${path.slice(1)}index.html`), 'utf8');
  const say = (message: string): void => void problems.push(`${path} ${message}`);

  const title = attr(html, /<title>([^<]*)<\/title>/) ?? '';
  const description = attr(html, /<meta\s+name="description"\s+content="([^"]*)"/) ?? '';
  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);

  if (!title) say('has no <title>');
  else if (title.length > 70) say(`title is ${title.length} chars; keep it under 70`);
  if (!description) say('has no meta description');
  else if (shownLength(description) > MAX_DESCRIPTION) {
    say(`description is ${shownLength(description)} chars; keep it within ${MAX_DESCRIPTION}`);
  }

  if (!absolute(canonical)) say(`canonical is missing or not absolute: ${canonical ?? '(none)'}`);
  else if (!canonical!.endsWith(path)) say(`canonical ${canonical} does not point at this page`);

  if (!/<script type="application\/ld\+json">/.test(html)) say('has no structured data');
  else {
    const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    try {
      const parsed = JSON.parse(ld) as { '@graph'?: { '@type'?: string; mainEntity?: unknown }[] };
      // The image section's own rules: breadcrumbs, per-image offers, lists, no token wording.
      problems.push(
        ...imagePageProblems(path, {
          title: title.replaceAll('&amp;', '&'),
          description,
          graph: (parsed['@graph'] ?? []) as Parameters<typeof imagePageProblems>[1]['graph'],
        }),
      );
      // The video section's: breadcrumbs, per-second offers, lists, no token wording.
      problems.push(
        ...videoPageProblems(path, {
          title: title.replaceAll('&amp;', '&'),
          description,
          graph: (parsed['@graph'] ?? []) as Parameters<typeof videoPageProblems>[1]['graph'],
        }),
      );
      // A FAQPage may only say what the page says. Search engines treat markup
      // that is not visible on the page as a defect, so every question and every
      // answer in the markup must appear, as written, in the visible text.
      const visible = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
      for (const node of parsed['@graph'] ?? []) {
        if (node['@type'] !== 'FAQPage') continue;
        const entities = Array.isArray(node.mainEntity)
          ? (node.mainEntity as { name?: string; acceptedAnswer?: { text?: string } }[])
          : [];
        if (entities.length === 0) say('has a FAQPage with no questions');
        for (const entity of entities) {
          for (const text of [entity.name, entity.acceptedAnswer?.text]) {
            if (!text || !visible.includes(escapeForHtml(text))) {
              say(`has FAQ markup that is not on the page: "${(text ?? '').slice(0, 60)}"`);
            }
          }
        }
      }
    } catch {
      say('has structured data that is not valid JSON');
    }
  }

  // A page's own share image has to be in the build, or the share renders as a
  // bare link; and only a piece of writing is an article.
  const ogImage = attr(html, /<meta property="og:image" content="([^"]*)"/);
  if (!absolute(ogImage)) say(`og:image is missing or not absolute: ${ogImage ?? '(none)'}`);
  const ownCard = /\/(og\/[^?"]+\.png)(\?|$)/.exec(ogImage ?? '')?.[1];
  if (ownCard && !existsSync(resolve(DIST, ownCard)))
    say(`og:image points at ${ownCard}, which is not in the build`);
  const ogType = attr(html, /<meta property="og:type" content="([^"]*)"/);
  const isArticle = /^\/writing\/[^/]+\/$/.test(path);
  if (ogType !== (isArticle ? 'article' : 'website')) {
    say(`og:type is ${ogType ?? '(none)'}; expected ${isArticle ? 'article' : 'website'}`);
  }

  const csp = attr(html, /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/);
  if (!csp) say('has no Content Security Policy');
  else if (csp.includes('unsafe-inline')) say('policy permits unsafe-inline');

  const links: string[] = [];
  for (const match of html.matchAll(/href="([^"]+)"/g)) {
    const href = match[1]!.replaceAll('&amp;', '&');
    if (/^(https?:|mailto:|data:|#)/.test(href)) continue;
    if (!resolvesInDist(href)) say(`links to ${href}, which is not in the build`);
    const target = sitePath(href);
    if (target !== null) links.push(target);
  }

  return { path, title, description, links };
}

async function main(): Promise<void> {
  const indexPath = resolve(DIST, 'index.html');
  if (!existsSync(indexPath)) {
    console.error('✗ dist/index.html does not exist — run `npm run build` first.');
    process.exitCode = 1;
    return;
  }

  const html = await readFile(indexPath, 'utf8');
  const problems: string[] = [];

  if (html.includes('%SITE_URL%')) {
    problems.push('the %SITE_URL% placeholder survived the build');
  }

  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
  if (!canonical) problems.push('no canonical link');
  else if (!absolute(canonical)) problems.push(`canonical is not an absolute https URL: ${canonical}`);

  // LaunchNest lists the site only while its verifier, which does not run
  // JavaScript, finds a followed link to the listing in this page's HTML. The
  // React footer draws one too, but only after scripts run - so the copy in
  // index.html is the one that counts, and nothing else would notice it gone.
  const launchnest = /<a href="https:\/\/launchnest\.io\/p\/promptspend"([^>]*)>([\s\S]*?)<\/a>/.exec(html);
  if (!launchnest) problems.push('no LaunchNest listing link in the static HTML');
  else {
    const rel = /\brel="([^"]*)"/.exec(launchnest[1]!)?.[1] ?? '';
    if (/\b(nofollow|sponsored|ugc)\b/.test(rel)) {
      problems.push(
        `the LaunchNest link is rel="${rel}"; their verifier refuses nofollow, sponsored and ugc`,
      );
    }
    // Their verifier refuses a self-hosted copy: the image must be theirs.
    if (!/<img\s[^>]*src="https:\/\/launchnest\.io\/badge\/promptspend\.svg[^"]*"/.test(launchnest[2]!)) {
      problems.push('the LaunchNest link in the static HTML has no launchnest.io badge image');
    }
  }

  // Fazier's free launch needs a followed link to its fazier.com listing on the home page,
  // and its verifier is assumed to read the HTML as LaunchNest's does. The
  // badge is a self-hosted copy, so the image is ours, under the base path.
  const fazier = /<a href="https:\/\/fazier\.com\/launches\/promptspend"([^>]*)>([\s\S]*?)<\/a>/.exec(html);
  if (!fazier) problems.push('no Fazier link in the static HTML');
  else {
    const rel = /\brel="([^"]*)"/.exec(fazier[1]!)?.[1] ?? '';
    if (/\b(nofollow|sponsored|ugc)\b/.test(rel)) {
      problems.push(`the Fazier link is rel="${rel}"; a listing link must not be nofollow, sponsored or ugc`);
    }
    const badge = `${basePath}fazier-badge-light.svg`;
    if (!fazier[2]!.includes(`src="${badge}"`)) {
      problems.push(`the Fazier link in the static HTML has no self-hosted ${badge} image`);
    } else if (!existsSync(resolve(DIST, 'fazier-badge-light.svg'))) {
      problems.push('the static Fazier badge points at fazier-badge-light.svg, which is not in the build');
    }
  }

  // PeerPush verifies a listing by finding any followed link back to it on the
  // home page; the badge in that link is our self-hosted copy.
  const peerpush = /<a href="https:\/\/peerpush\.com\/p\/promptspend"([^>]*)>([\s\S]*?)<\/a>/.exec(html);
  if (!peerpush) problems.push('no PeerPush link in the static HTML');
  else {
    const rel = /\brel="([^"]*)"/.exec(peerpush[1]!)?.[1] ?? '';
    if (/\b(nofollow|sponsored|ugc)\b/.test(rel)) {
      problems.push(
        `the PeerPush link is rel="${rel}"; a listing link must not be nofollow, sponsored or ugc`,
      );
    }
    if (!peerpush[2]!.includes(`src="${basePath}peerpush-badge.svg"`)) {
      problems.push(
        `the PeerPush link in the static HTML has no self-hosted ${basePath}peerpush-badge.svg image`,
      );
    } else if (!existsSync(resolve(DIST, 'peerpush-badge.svg'))) {
      problems.push('the static PeerPush badge points at peerpush-badge.svg, which is not in the build');
    }
  }

  // Makerora approves a free listing only once its verifier finds the badge
  // link on the site, and that verifier may not run JavaScript; the badge in
  // the link is our self-hosted copy.
  const makerora = /<a href="https:\/\/themakerora\.com\/product\/promptspend"([^>]*)>([\s\S]*?)<\/a>/.exec(
    html,
  );
  if (!makerora) problems.push('no Makerora link in the static HTML');
  else {
    const rel = /\brel="([^"]*)"/.exec(makerora[1]!)?.[1] ?? '';
    if (/\b(nofollow|sponsored|ugc)\b/.test(rel)) {
      problems.push(
        `the Makerora link is rel="${rel}"; a listing link must not be nofollow, sponsored or ugc`,
      );
    }
    if (!makerora[2]!.includes(`src="${basePath}makerora-badge.svg"`)) {
      problems.push(
        `the Makerora link in the static HTML has no self-hosted ${basePath}makerora-badge.svg image`,
      );
    } else if (!existsSync(resolve(DIST, 'makerora-badge.svg'))) {
      problems.push('the static Makerora badge points at makerora-badge.svg, which is not in the build');
    }
  }

  // Serverdex keeps the free listing live only while its hourly check finds a
  // followed link to serverdex.io on the home page.
  const serverdex =
    /<a href="https:\/\/serverdex\.io\/server\/io-github-andrewavery7-promptspend"([^>]*)>([\s\S]*?)<\/a>/.exec(
      html,
    );
  if (!serverdex) problems.push('no Serverdex link in the static HTML');
  else {
    const rel = /\brel="([^"]*)"/.exec(serverdex[1]!)?.[1] ?? '';
    if (/\b(nofollow|sponsored|ugc)\b/.test(rel)) {
      problems.push(
        `the Serverdex link is rel="${rel}"; a listing link must not be nofollow, sponsored or ugc`,
      );
    }
    if (!serverdex[2]!.includes(`src="${basePath}serverdex-badge-light.svg"`)) {
      problems.push(
        `the Serverdex link in the static HTML has no self-hosted ${basePath}serverdex-badge-light.svg image`,
      );
    } else if (!existsSync(resolve(DIST, 'serverdex-badge-light.svg'))) {
      problems.push(
        'the static Serverdex badge points at serverdex-badge-light.svg, which is not in the build',
      );
    }
  }

  // Buildlist publishes the free listing once it finds a link to buildlist.io
  // on the home page.
  const buildlist = /<a href="https:\/\/buildlist\.io"([^>]*)>([\s\S]*?)<\/a>/.exec(html);
  if (!buildlist) problems.push('no Buildlist link in the static HTML');
  else {
    const rel = /\brel="([^"]*)"/.exec(buildlist[1]!)?.[1] ?? '';
    if (/\b(nofollow|sponsored|ugc)\b/.test(rel)) {
      problems.push(
        `the Buildlist link is rel="${rel}"; a listing link must not be nofollow, sponsored or ugc`,
      );
    }
    if (!buildlist[2]!.includes(`src="${basePath}buildlist-badge-light.svg"`)) {
      problems.push(
        `the Buildlist link in the static HTML has no self-hosted ${basePath}buildlist-badge-light.svg image`,
      );
    } else if (!existsSync(resolve(DIST, 'buildlist-badge-light.svg'))) {
      problems.push(
        'the static Buildlist badge points at buildlist-badge-light.svg, which is not in the build',
      );
    }
  }

  // What a visitor or crawler with no JavaScript is given. The calculator draws
  // everything itself, so the raw HTML used to say 36 words and link nowhere.
  const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] ?? '';
  if (!/<h1>[^<]{10,}<\/h1>/.test(noscript))
    problems.push('the home page has no heading for readers without JavaScript');
  if (
    noscript
      .replace(/<[^>]*>/g, ' ')
      .split(/\s+/)
      .filter(Boolean).length < 60
  ) {
    problems.push('the home page gives readers without JavaScript fewer than 60 words');
  }
  for (const hub of ['models', 'providers', 'compare', 'free-tiers', 'writing', 'data']) {
    if (!noscript.includes(`href="./${hub}/"`))
      problems.push(`the home page's no-JavaScript text does not link ${hub}/`);
    else if (!existsSync(resolve(DIST, hub, 'index.html'))) {
      problems.push(`the home page links ${hub}/, which is not in the build`);
    }
  }

  const ogImage = attr(html, /<meta property="og:image" content="([^"]*)"/);
  if (!ogImage) problems.push('no og:image — shares will render as a bare link');
  else if (!absolute(ogImage)) problems.push(`og:image is not absolute: ${ogImage}`);

  const ogUrl = attr(html, /<meta property="og:url" content="([^"]*)"/);
  if (!absolute(ogUrl)) problems.push('og:url is missing or not absolute');

  const title = attr(html, /<title>([^<]*)<\/title>/);
  if (!title) problems.push('no <title>');
  // Not a hard SEO rule, but past roughly 70 characters Google truncates and
  // the tail stops doing any work.
  else if (title.length > 70) problems.push(`<title> is ${title.length} chars; keep it under 70`);

  const description = attr(html, /<meta\s+name="description"\s+content="([^"]*)"/);
  if (!description) problems.push('no meta description');
  else if (shownLength(description) > MAX_DESCRIPTION) {
    problems.push(`meta description is ${shownLength(description)} chars; keep it within ${MAX_DESCRIPTION}`);
  }

  if (!/<script type="application\/ld\+json">/.test(html)) {
    problems.push('no JSON-LD structured data');
  } else {
    const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    try {
      const parsed = JSON.parse(ld) as { url?: string };
      if (!absolute(parsed.url)) problems.push('JSON-LD url is missing or not absolute');
    } catch {
      problems.push('JSON-LD is not valid JSON');
    }
  }

  // The og:image has to exist as a file, not just as a URL in a tag.
  if (!existsSync(resolve(DIST, 'social-card.png'))) {
    problems.push('dist/social-card.png is missing — og:image points at a 404');
  }
  for (const file of ['robots.txt', 'sitemap.xml']) {
    if (!existsSync(resolve(DIST, file))) problems.push(`dist/${file} was not generated`);
  }
  // Without the key file every IndexNow submission is refused, and the only
  // sign is a 403 in a job nobody reads.
  if (!existsSync(resolve(DIST, INDEXNOW_KEY_FILE))) {
    problems.push(`dist/${INDEXNOW_KEY_FILE} is missing — IndexNow submissions would be refused`);
  }

  if (!existsSync(resolve(DIST, 'llms.txt'))) {
    problems.push('dist/llms.txt was not generated');
  } else {
    const llms = await readFile(resolve(DIST, 'llms.txt'), 'utf8');
    // It is an index, so it is worth checking it actually indexes something —
    // an empty catalog would still produce a well-formed but useless file.
    if (!llms.startsWith('# PromptSpend')) problems.push('llms.txt does not start with an H1');
    for (const path of ['/models/', '/compare/', '/data/pricing.json', '/receipt/', '/receipt/spec.json']) {
      if (!llms.includes(path)) problems.push(`llms.txt does not link to ${path}`);
    }
    if (canonical && !llms.includes(new URL(canonical).origin)) {
      problems.push('llms.txt does not use absolute URLs on the canonical host');
    }
  }

  // The agent-readable markdown files: long form of llms.txt and the homepage.
  for (const file of ['llms-full.txt', 'index.md']) {
    if (!existsSync(resolve(DIST, file))) {
      problems.push(`dist/${file} was not generated`);
      continue;
    }
    const text = await readFile(resolve(DIST, file), 'utf8');
    if (text.trim().length === 0) problems.push(`${file} is empty`);
    if (!text.startsWith('# PromptSpend')) problems.push(`${file} does not start with an H1`);
    if (canonical) {
      const origin = new URL(canonical).origin;
      if (!text.includes(origin)) problems.push(`${file} does not use absolute URLs on the canonical host`);
      const links = [...text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]!);
      for (const link of links) {
        if (/promptspend\.com|github\.io/.test(link) && !link.startsWith(origin)) {
          problems.push(`${file} links to a non-canonical host: ${link}`);
        }
      }
    }
  }
  if (canonical && existsSync(resolve(DIST, 'index.html'))) {
    const home = await readFile(resolve(DIST, 'index.html'), 'utf8');
    for (const file of ['index.md', 'llms.txt', 'llms-full.txt']) {
      if (!home.includes(`${canonical.replace(/\/$/, '')}/${file}`)) {
        problems.push(`homepage <head> does not announce /${file}`);
      }
    }
  }

  // ---------------------------------------------- featured comparison depth
  // The featured pages exist to be worth citing (SEO register 3.8). If a
  // template change ever drops their analysis, the build says so rather than
  // quietly shipping them back at ~220 words. Provider pages likewise keep
  // their sub-headed sections (3.7).
  const catalogFile = resolve(ROOT, 'public/data/pricing.json');
  const site = await buildSitePages(
    JSON.parse(await readFile(catalogFile, 'utf8')) as PricingCatalog,
    await readLedger(),
  );
  if (site.set.featured.size < 10)
    problems.push(`only ${site.set.featured.size} comparisons are featured; the rule should find 10 or more`);
  {
    for (const slug of site.set.featured) {
      const file = resolve(DIST, 'compare', slug, 'index.html');
      if (!existsSync(file)) {
        problems.push(`featured comparison /compare/${slug}/ was not built`);
        continue;
      }
      const page = await readFile(file, 'utf8');
      const main = /<main[\s\S]*?<\/main>/.exec(page)?.[0] ?? '';
      const words = main
        .replace(/<[^>]*>/g, ' ')
        .split(/\s+/)
        .filter(Boolean).length;
      if (words < 450)
        problems.push(`featured comparison /compare/${slug}/ has ${words} words; it should have 450 or more`);
      for (const heading of ['Verdict by workload', 'Where the answer flips', 'Benchmark']) {
        if (!main.includes(`<h2>${heading}</h2>`))
          problems.push(`featured comparison /compare/${slug}/ lost its "${heading}" section`);
      }
    }
  }
  const providerDir = resolve(DIST, 'providers');
  if (existsSync(providerDir)) {
    for (const entry of await readdir(providerDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const page = await readFile(resolve(providerDir, entry.name, 'index.html'), 'utf8');
      if (!page.includes('<h2>Discounts: caching and batch</h2>')) {
        problems.push(`/providers/${entry.name}/ lost its sub-headed sections`);
      }
    }
  }

  // ------------------------------------------------------- generated pages

  const discoveredPages = await findPages();
  const pages: string[] = [];
  const noIndexPages: string[] = [];
  for (const path of discoveredPages) {
    if (await isNoIndexPage(path)) noIndexPages.push(path);
    else pages.push(path);
  }
  // A page the owner has not approved yet must leave no trace in the site.
  if (!PUBLISH_PRICE_SITES) {
    const slug = PRICE_SITES_PATH.replaceAll('/', '');
    if (discoveredPages.includes(PRICE_SITES_PATH)) problems.push(`${PRICE_SITES_PATH} is not approved yet`);
    for (const entry of await readdir(DIST, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(html|xml|txt|md|js|json|css|csv|svg)$|^_/.test(entry.name)) continue;
      const file = join(entry.parentPath, entry.name);
      if ((await readFile(file, 'utf8')).includes(slug)) problems.push(`${file} names ${PRICE_SITES_PATH}`);
    }
  }
  if (pages.length === 0) {
    problems.push('no generated pages found — did `npm run build:pages` run?');
  }

  const reports: PageReport[] = [];
  for (const path of pages) reports.push(await checkGeneratedPage(path, problems));

  // Duplicate titles are how a set of programmatic pages gets read as one page
  // repeated — which is exactly what they must not look like.
  for (const field of ['title', 'description'] as const) {
    const seen = new Map<string, string[]>();
    for (const report of reports) {
      seen.set(report[field], [...(seen.get(report[field]) ?? []), report.path]);
    }
    for (const [value, paths] of seen) {
      if (paths.length > 1) {
        problems.push(`${paths.length} pages share a ${field} (${paths.slice(0, 3).join(', ')}): ${value}`);
      }
    }
  }

  if (existsSync(resolve(DIST, 'sitemap.xml'))) {
    const locs = await sitemapLocs(resolve(DIST, 'sitemap.xml'), problems);
    const first = locs[0];
    if (canonical && first && !first.startsWith(new URL(canonical).origin)) {
      problems.push(`sitemap host (${first}) disagrees with the canonical host (${canonical})`);
    }
    if (locs.length !== new Set(locs).size) problems.push('sitemap.xml lists a URL twice');

    // A sitemap lists pages, not scenarios: an address with a query string is
    // one of the calculator's own links, which robots.txt asks crawlers to skip.
    for (const loc of locs) {
      if (new URL(loc).search !== '') problems.push(`sitemap.xml lists ${loc}, which has a query string`);
    }

    const listed = new Set(locs.map((loc) => new URL(loc).pathname));
    // Comparisons deliberately kept out of the sitemap (still built, linked and
    // indexable). They must be absent from it, and none may be featured.
    const { held } = site;
    for (const path of pages) {
      // The sitemap carries absolute URLs, whose pathname already includes the
      // base path; compare the two on the same footing.
      const inSitemap = listed.has(`${basePath}${path.slice(1)}`);
      if (held.has(path)) {
        if (inSitemap) problems.push(`${path} is held out of the sitemap but listed in sitemap.xml`);
      } else if (!inSitemap) problems.push(`${path} is not in sitemap.xml`);
    }
    for (const path of held) {
      if (!pages.includes(path))
        problems.push(`${path} is held out of the sitemap but is not an indexable page`);
    }
    for (const slug of site.set.featured) {
      if (held.has(`/compare/${slug}/`))
        problems.push(`featured comparison /compare/${slug}/ is held out of the sitemap`);
    }
    // The reverse: a sitemap is a list of pages to index, so naming one that
    // says noindex is a contradiction Search Console reports as an error. The
    // retired-comparison signposts are the pages this guards.
    for (const path of noIndexPages) {
      if (listed.has(`${basePath}${path.slice(1)}`))
        problems.push(`${path} is noindex but listed in sitemap.xml`);
    }
  }

  // ------------------------------------------------- no page left on its own

  // A page nothing links to is a page a crawler is given no reason to value,
  // and the build used to publish three articles in exactly that state. Every
  // indexable page must be linked from at least one other page.
  const inbound = new Map<string, Set<string>>(pages.map((path) => [path, new Set<string>()]));
  for (const report of reports) {
    for (const target of report.links) {
      if (target !== report.path) inbound.get(target)?.add(report.path);
    }
  }
  for (const [path, from] of inbound) {
    if (from.size === 0) problems.push(`${path} is in the sitemap but no page links to it`);
  }

  // The list of articles has to list every article.
  const writingIndex = reports.find((report) => report.path === '/writing/');
  if (writingIndex) {
    for (const path of pages.filter(
      (candidate) => candidate.startsWith('/writing/') && candidate !== '/writing/',
    )) {
      if (!writingIndex.links.includes(path)) problems.push(`/writing/ does not list ${path}`);
    }
  } else if (pages.some((candidate) => candidate.startsWith('/writing/'))) {
    problems.push('there are articles under /writing/ but no /writing/ page lists them');
  }

  // ---------------------------------------------- crawler and visitor files

  if (existsSync(resolve(DIST, 'robots.txt'))) {
    const robots = await readFile(resolve(DIST, 'robots.txt'), 'utf8');
    if (!/^Disallow:\s*\/\*\?m=\s*$/m.test(robots)) {
      problems.push(
        "robots.txt does not ask crawlers to skip the calculator's scenario links (Disallow: /*?m=)",
      );
    }
    if (!/^Sitemap:\s*\S+\/sitemap\.xml\s*$/m.test(robots))
      problems.push('robots.txt does not name sitemap.xml');
  }

  // GitHub Pages serves 404.html for any address that does not exist.
  if (!existsSync(resolve(DIST, '404.html'))) {
    problems.push("dist/404.html was not generated; missing addresses fall through to GitHub's bare page");
  } else {
    const notFound = await readFile(resolve(DIST, '404.html'), 'utf8');
    if (!/<meta name="robots" content="[^"]*noindex/.test(notFound)) problems.push('404.html is not noindex');
    if (!/href="[^"]*\/models\//.test(notFound)) problems.push('404.html does not link to the model prices');
  }

  for (const file of ['favicon.ico', 'favicon.svg']) {
    if (!existsSync(resolve(DIST, file))) problems.push(`dist/${file} is missing; the tab icon is a 404`);
  }
  if (!/<link rel="icon" href="[^"]*favicon\.ico"/.test(html)) {
    problems.push('the home page does not link favicon.ico');
  }

  // Every page declares its type, the `page_type` Google Analytics receives.
  const htmlFiles = await findHtmlFiles();
  const typed = await Promise.all(
    htmlFiles.map(async (file) => ({ file, html: await readFile(resolve(DIST, file), 'utf8') })),
  );
  problems.push(...pageTypeProblems(typed));

  // Cloudflare's Email Address Obfuscation turns any address outside
  // `<!--email_off-->` markers into a /cdn-cgi/l/email-protection link, which
  // crawlers report as a broken link on every page that carries it.
  // This only reads our own build output; split on the markers rather than
  // strip them, so the text between pairs is what gets searched.
  for (const { file, html: page } of typed) {
    const outside = page
      .split('<!--email_off-->')
      .map((part, index) => (index === 0 ? part : part.split('<!--/email_off-->').slice(1).join('')))
      .join('');
    const address = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.exec(outside);
    if (address) {
      problems.push(
        `dist/${file} shows ${address[0]} outside <!--email_off--> markers; Cloudflare will rewrite it`,
      );
    }
  }

  if (problems.length === 0) {
    console.log(`✓ Discoverable — canonical ${canonical}`);
    console.log(`  title       ${title!.length} chars`);
    console.log(`  description ${description!.length} chars`);
    console.log(`  og:image    ${ogImage}`);
    console.log(`  generated   ${reports.length} pages: unique titles, valid data, every link resolves`);
    console.log(`  page types  ${typed.length - UNTYPED_FILES.length} HTML pages, each with its type`);
    return;
  }
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
