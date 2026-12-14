// Builds index.html for the "AI Model Cost Calculator: Compare LLM API Prices" Claude artifact
// (https://claude.ai/artifact/RbzTd7wKbKXA4tB7aY4AHb) from PromptSpend's published prices.
//
// Usage:
//   node build.mjs                      build from today's prices (see SOURCES below)
//   node build.mjs --live <sha256>      same, and compare with the page now live by fingerprint
//   node build.mjs --live-file <path>   same, and compare with a saved copy of the live page
//   node build.mjs <file-or-url>        build from one particular pricing.json
//
// Use --live-file for pages published from a cloud session: the cloud's artifact tool puts
// the page inside an outer page of its own (a doctype, a base style and a <body>), so the
// live fingerprint never matches the built file even when nothing changed. --live-file sets
// that outer page aside before comparing. The outer page changes nothing visible: the
// calculator's own styles (colors, fonts, margins, dark mode) come later and win.
//
// The last line printed is always one of:
//   RESULT: changed     index.html differs from the live page (or no --live given): publish it
//   RESULT: unchanged   index.html matches the live page: nothing to publish
//   RESULT: failed      no usable price file; index.html was NOT touched
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, 'index.html');

// Tried in order. The live site is the deployed truth. Cloud runs usually cannot reach it
// (their network allows GitHub but not other sites), so they fall through to the same file
// on GitHub, which the daily sync commits before deploying.
const SOURCES = [
  'https://promptspend.com/data/pricing.json',
  'https://raw.githubusercontent.com/AndrewAvery7/promptspend/main/public/data/pricing.json',
];

const args = process.argv.slice(2);
let live = '';
const liveAt = args.indexOf('--live');
if (liveAt !== -1) {
  live = (args[liveAt + 1] ?? '').toLowerCase();
  args.splice(liveAt, 2);
}
let liveFile = '';
const liveFileAt = args.indexOf('--live-file');
if (liveFileAt !== -1) {
  liveFile = args[liveFileAt + 1] ?? '';
  args.splice(liveFileAt, 2);
}
const sources = args.length ? [args[0]] : SOURCES;

// Throw rather than process.exit(): exiting while fetch is still closing its sockets
// crashes Node on Windows. main() catches this and sets the exit code instead.
class NotBuilt extends Error {}
function fail(msg) {
  throw new NotBuilt(msg);
}

async function load(src) {
  if (!/^https:\/\//.test(src)) return JSON.parse(readFileSync(src, 'utf8'));
  const res = await fetch(src, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res.json();
}

// A half-written or broken file must never replace a good page.
function problem(d) {
  if (d?.schemaVersion !== 2) return `unexpected schemaVersion ${d?.schemaVersion}`;
  if (!Array.isArray(d.models) || !Array.isArray(d.providers)) return 'models or providers missing';
  const gen = Date.parse(d.generatedAt);
  if (!Number.isFinite(gen)) return `bad generatedAt ${d.generatedAt}`;
  const ageDays = (Date.now() - gen) / 864e5;
  if (ageDays > 4) return `prices are ${ageDays.toFixed(1)} days old; PromptSpend's daily sync may be stuck`;
  return '';
}

async function main() {
  let d;
  const tried = [];
  for (const src of sources) {
    try {
      const candidate = await load(src);
      const why = problem(candidate);
      if (!why) {
        d = candidate;
        console.log(`Prices from ${src}`);
        break;
      }
      tried.push(`${src}: ${why}`);
    } catch (e) {
      tried.push(`${src}: ${e.message}`);
    }
  }
  if (!d) fail(tried.join('; '));

  // Same rule as src/lib/seo/slug.ts modelSlug(), so every link lands on a real page.
  const slug = (id) =>
    id
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/^([a-z0-9]+)-\1-/, '$1-');

  // Current models, plus older ones a lab still sells (status "legacy"). The page shows the
  // older ones only when a visitor switches them on. Retired models are left out: nobody can buy them.
  const models = d.models.filter((m) => (m.status === 'current' || m.status === 'legacy') && !m.aliasOf);
  const currentCount = models.filter((m) => m.status === 'current').length;
  if (currentCount < 80) fail(`only ${currentCount} current models (expected 80+)`);
  const bad = models.filter(
    (m) =>
      !(
        Number.isFinite(m.pricing?.input) &&
        Number.isFinite(m.pricing?.output) &&
        m.provenance?.lastVerified
      ),
  );
  if (bad.length) fail(`${bad.length} models lack prices or a checked date, e.g. ${bad[0].id}`);
  const used = new Set(models.map((m) => m.providerId));
  const P = Object.fromEntries(
    d.providers.filter((p) => used.has(p.id)).map((p) => [p.id, [p.name, p.country]]),
  );
  const missingLab = [...used].filter((id) => !P[id]);
  if (missingLab.length) fail(`models point at unknown labs: ${missingLab.join(', ')}`);
  const n = (v) => (typeof v === 'number' ? v : null);

  const M = models.map((m) => {
    const p = m.pricing;
    const lc = p.longContext
      ? [
          p.longContext.thresholdTokens,
          p.longContext.input,
          p.longContext.output,
          n(p.longContext.cachedInput),
        ]
      : null;
    const intro = p.intro ? [p.intro.input, p.intro.output, n(p.intro.cachedInput), p.intro.until] : null;
    return [
      slug(m.id),
      m.displayName,
      m.providerId,
      p.input,
      p.output,
      n(p.cachedInput),
      n(p.batchDiscount),
      lc,
      intro,
      m.provenance.lastVerified,
      m.provenance.verifiedUrl ?? null,
      n(m.capabilityIndex),
      m.contextWindow,
      m.status === 'legacy' ? 1 : 0,
    ];
  });

  const template = readFileSync(join(here, 'template.html'), 'utf8');
  if (!template.includes('/*DATA*/null')) fail('template.html lost its /*DATA*/null marker');

  // Every listed country needs a drawn flag (PromptSpend rule). A missing one still builds,
  // the row just shows no flag, but it is reported so the flag can be added to template.html.
  const flagBlock = template.slice(template.indexOf('const FLAGS'), template.indexOf('const COUNTRY'));
  const drawn = new Set([...flagBlock.matchAll(/^\s+([A-Z]{2}):/gm)].map((x) => x[1]));
  const noFlag = [...new Set(Object.values(P).map((p) => p[1]))].filter((cc) => !drawn.has(cc));
  if (noFlag.length) {
    console.warn(
      `WARNING: no flag drawn yet for ${noFlag.join(', ')}; add it to FLAGS and COUNTRY in template.html`,
    );
  }

  const generated = d.generatedAt.slice(0, 10);
  const data = JSON.stringify({ generated, P, M }).replace(/</g, '\\u003c');
  const olderCount = M.length - currentCount;
  const currentLabs = new Set(models.filter((m) => m.status === 'current').map((m) => m.providerId));
  const html = template
    .replace('/*DATA*/null', data)
    .replaceAll('{{COUNT}}', String(currentCount))
    .replaceAll('{{OLDER}}', String(olderCount))
    .replaceAll('{{LABS}}', String(currentLabs.size));

  writeFileSync(OUT, html);
  const sha = createHash('sha256').update(html).digest('hex');
  console.log(
    `index.html: ${currentCount} models (+${olderCount} older), ${currentLabs.size} labs, prices as of ${generated}, ${Buffer.byteLength(html)} bytes, sha256 ${sha}`,
  );
  const same = (live && live === sha) || (liveFile && sameAsLive(html, liveFile));
  console.log(same ? 'RESULT: unchanged' : 'RESULT: changed');
}

// The outer page the cloud artifact tool adds starts like this and ends with </body></html>.
const SHELL_START = '<!doctype html><html><head>';
const SHELL_HEAD_END = '</head><body>';

// True when the saved live page is the built page, either as is or inside the cloud's
// outer page. An unreadable file counts as different, so the job publishes.
function sameAsLive(html, path) {
  let page;
  try {
    page = readFileSync(path, 'utf8');
  } catch {
    console.log(`Could not read the live page at ${path}; treating it as changed.`);
    return false;
  }
  if (page === html) return true;
  if (page.startsWith(SHELL_START)) {
    const at = page.indexOf(SHELL_HEAD_END);
    if (at !== -1) {
      let inner = page.slice(at + SHELL_HEAD_END.length);
      inner = inner.replace(/<\/body><\/html>\s*$/, '');
      if (inner.trim() === html.trim()) {
        console.log("The live page is this build inside the cloud tool's outer page.");
        return true;
      }
    }
  }
  return false;
}

try {
  await main();
} catch (e) {
  if (!(e instanceof NotBuilt)) throw e;
  console.error(`Not built: ${e.message}`);
  console.log('RESULT: failed');
  process.exitCode = 1;
}
