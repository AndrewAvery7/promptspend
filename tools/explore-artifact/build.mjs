// Builds index.html for the "AI model cost calculator" Claude artifact
// (https://claude.ai/artifact/RbzTd7wKbKXA4tB7aY4AHb) from PromptSpend's published prices.
//
// Usage:
//   node build.mjs                      build from today's prices (see SOURCES below)
//   node build.mjs --live <sha256>      same, and compare with the page now live
//   node build.mjs <file-or-url>        build from one particular pricing.json
//
// The last line printed is always one of:
//   RESULT: changed     index.html differs from the live page (or no --live given): publish it
//   RESULT: unchanged   index.html is byte-for-byte the live page: nothing to publish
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

  const models = d.models.filter((m) => m.status === 'current' && !m.aliasOf);
  if (models.length < 80) fail(`only ${models.length} current models (expected 80+)`);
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
  const html = template
    .replace('/*DATA*/null', data)
    .replaceAll('{{COUNT}}', String(M.length))
    .replaceAll('{{LABS}}', String(Object.keys(P).length));

  writeFileSync(OUT, html);
  const sha = createHash('sha256').update(html).digest('hex');
  console.log(
    `index.html: ${M.length} models, ${Object.keys(P).length} labs, prices as of ${generated}, ${Buffer.byteLength(html)} bytes, sha256 ${sha}`,
  );
  console.log(live && live === sha ? 'RESULT: unchanged' : 'RESULT: changed');
}

try {
  await main();
} catch (e) {
  if (!(e instanceof NotBuilt)) throw e;
  console.error(`Not built: ${e.message}`);
  console.log('RESULT: failed');
  process.exitCode = 1;
}
