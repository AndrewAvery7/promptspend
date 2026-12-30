import { defineConfig, type Plugin } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderReceiptInstructions, renderReceiptSpecJson } from './src/receipt/receiptSpec';
import { GA_POLICY_COLLECT_ORIGINS, GA_POLICY_SCRIPT_ORIGINS } from './src/lib/analytics/config';
import { AHREFS_ORIGIN } from './src/lib/analytics/ahrefs';
import {
  AD_PIXEL_CONNECT_ORIGINS,
  AD_PIXEL_IMG_ORIGINS,
  AD_PIXEL_SCRIPT_ORIGINS,
} from './src/lib/analytics/ad-pixels';
import { CLARITY_POLICY_ORIGINS } from './src/lib/analytics/clarity';
import { EARLY_CLICKS_SCRIPT } from './src/lib/early-clicks';
import { earlyPricesScript } from './src/lib/early-prices';

// GitHub Pages serves the site from /<repo>/ unless a custom domain is configured;
// set BASE_PATH=/ in the workflow when deploying to one. The dev server always
// serves from the root so local URLs stay simple.
//
// `??` is not enough here: an unset GitHub Actions variable arrives as an empty
// string, not as undefined, which would silently build every asset path
// relative to nothing and produce a site that 404s its own JavaScript.
const base =
  (process.env.BASE_PATH ?? '').trim() || (process.env.NODE_ENV === 'production' ? '/promptspend/' : '/');

/** Turnstile's widget. A third-party origin the site may run code from. */
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

/**
 * Cloudflare Web Analytics' beacon, the other one (owner-approved 2026-10-05).
 * Cloudflare injects it into every page because promptspend.com is proxied
 * through Cloudflare with Web Analytics' automatic setup. That setup reports to
 * the site's own `/cdn-cgi/rum`, so `connect-src` stays `'self'` for it: no
 * script may post anywhere new, which is the property `connect-src` exists for.
 */
const WEB_ANALYTICS_SCRIPT_ORIGIN = 'https://static.cloudflareinsights.com';

/*
 * Google Analytics 4 (owner decision 2026-10-06; paused for part of 2026-10-29, when the policy admitted none of this): `gtag.js` from Google Tag
 * Manager's host, and its reports to Google Analytics' collection hosts. Both
 * lists live in `src/lib/analytics/config.ts`, beside the Measurement ID, so
 * the page cannot load an ID whose reports its own policy blocks.
 */

const CSP_PLACEHOLDER = '%CSP%';
const SITE_URL_PLACEHOLDER = '%SITE_URL%';
const MODEL_COUNT_PLACEHOLDER = '%MODEL_COUNT%';

/**
 * How many models the title tag and the meta description may claim.
 *
 * They said "70+ models" while the page under them said 69 and the README badge
 * said 69 — the catalog holds 70 rows, one of which is an alias, and nothing was
 * checking. A number in a `<title>` is the worst place for that: it is the line
 * that shows in a search result and a browser tab, and it is the line nobody
 * re-reads.
 *
 * A hand-written figure here would be wrong the first morning the sync captures
 * a new family, so it is read from the catalog at build time instead. The same
 * reasoning as the README badges, with the advantage that this one cannot go
 * stale between syncs because nobody has to remember it.
 *
 * Aliases are excluded, matching `Catalog.primaryModels` and the badge: an id
 * that routes to another model is not a second model.
 */
function primaryModelCount(): number {
  const catalog = JSON.parse(
    readFileSync(fileURLToPath(new URL('./public/data/pricing.json', import.meta.url)), 'utf8'),
  ) as { models: { aliasOf?: string }[] };
  return catalog.models.filter((model) => model.aliasOf === undefined).length;
}

/**
 * What the Receipt page shows in its tape and its header before its own fetch of
 * the catalog has come back: the figures as they stand in this build.
 *
 * That page draws itself as soon as its script runs and learns the catalog a
 * few hundred milliseconds later, so without these the freshness line and the
 * tape appear a beat after everything else. They are the same figures the live
 * fetch will return unless the data changes between the deploy and the visit,
 * in which case the live ones replace them, as they always did.
 *
 * Written by `scripts/build-chrome-data.ts` (run by `npm run build` just before
 * Vite) rather than computed here: this file is loaded by Node without the
 * project's path aliases or module resolution, so it cannot import the tape's
 * component. Absent (a dev server, a test run), the page simply waits for the
 * fetch as before.
 */
function buildTimeChrome(): {
  freshness: object | null;
  tickerHtml: string | null;
  homeShellHtml: string | null;
  receiptShellHtml: string | null;
  receiptExample: object | null;
  newestModels: object[] | null;
} {
  try {
    const file = fileURLToPath(new URL('./.generated/chrome.json', import.meta.url));
    const data = JSON.parse(readFileSync(file, 'utf8')) as {
      freshness?: object;
      tickerHtml?: string;
      homeShellHtml?: string;
      receiptShellHtml?: string;
      receiptExample?: object;
      newestModels?: object[];
    };
    return {
      freshness: data.freshness ?? null,
      tickerHtml: data.tickerHtml ?? null,
      // Drawn with a placeholder base path (scripts/build-chrome-data.ts); this
      // file is the one that knows the real one.
      homeShellHtml: data.homeShellHtml?.replaceAll('/__PS_BASE__/', base) ?? null,
      receiptShellHtml: data.receiptShellHtml?.replaceAll('/__PS_BASE__/', base) ?? null,
      receiptExample: data.receiptExample ?? null,
      newestModels: data.newestModels ?? null,
    };
  } catch {
    return {
      freshness: null,
      tickerHtml: null,
      homeShellHtml: null,
      receiptShellHtml: null,
      receiptExample: null,
      newestModels: null,
    };
  }
}

/**
 * Write the homepage's tape, header and hero into index.html's #root
 * (src/components/HomeShell.tsx), so the headline paints with the page instead
 * of after the app's code and the price list: about 3 s on Google's phone test
 * before this. The app renders beside it and removes it in the frame its full page is drawn
 * (src/lib/static-shell.ts). The wrapper is `display: contents`, so it adds no box of its own.
 */
function homeShell(html: string | null, receiptHtml: string | null): Plugin {
  const script =
    EARLY_CLICKS_SCRIPT + earlyPricesScript(`${base}data/pricing.json`, `${base}data/sync-status.json`);
  const hash = createHash('sha256').update(script).digest('hex').slice(0, 8);
  const earlyClicks = `assets/early-clicks.${hash}.js`;
  // Asks for the prices, and remembers a click on those buttons until the page is there to answer it.
  // Not `async`: it has to be listening before they are on screen, and it loads beside the stylesheet,
  // which the first paint waits for anyway.
  const earlyTag = { tag: 'script', attrs: { src: `${base}${earlyClicks}` }, injectTo: 'head' as const };
  return {
    name: 'promptspend-home-shell',
    transformIndexHtml(page, ctx) {
      if (receiptHtml && ctx.path === '/receipt/index.html') {
        // In place of the words this page carries for a build without it (a dev server).
        const words = /(<div id="receipt-root">)[\s\S]*?<\/main>/;
        if (!words.test(page)) throw new Error('receipt/index.html has no #receipt-root to draw into');
        return {
          html: page.replace(
            words,
            (_, open: string) => `${open}<div class="home-shell">${receiptHtml}</div>`,
          ),
          tags: ctx.bundle ? [earlyTag] : [],
        };
      }
      if (!html || ctx.path !== '/index.html') return undefined;
      const marker = '<div id="root">';
      if (!page.includes(marker)) throw new Error('index.html has no <div id="root"> for the home shell');
      return {
        html: page.replace(
          marker,
          `${marker}
      <div class="home-shell">${html}</div>`,
        ),
        tags: ctx.bundle ? [earlyTag] : [],
      };
    },
    generateBundle() {
      if (html) this.emitFile({ type: 'asset', fileName: earlyClicks, source: script });
    },
  };
}

/**
 * Ask for the header's typefaces in the page's `<head>`, on the calculator and
 * the Receipt page.
 *
 * A font the page learns about only from its stylesheet is fetched once text
 * that needs it has been laid out, so the header was drawn in a stand-in face
 * and redrawn a moment later, with the buttons on its right shifting as the
 * widths changed. A preload starts the fetch with the page, so the real faces are
 * usually there for the first paint. The generated pages do the same, from
 * `scripts/build-pages.ts`, which finds the same two files by the same names.
 *
 * Two, not all five header faces: the wordmark's and the nav's, whose widths
 * move the header. Every extra preload competes with the stylesheet for the
 * first round trips (see the note on `HEADER_FONTS` there for the measurement).
 *
 * Both add a third, body text's regular weight. Their hero is in the
 * HTML (`homeShell`) and the app draws the same hero again once it loads; when
 * the first drawing used a stand-in face, the second came out a few pixels
 * larger and Google's test dated the page's largest paint from it, after the
 * app's code (2.9 s on its phone profile, November 2026; up to 5.4 s on the
 * Receipt page, December 2026).
 */
function preloadHeaderFonts(): Plugin {
  const faces = [
    'space-grotesk-latin-700-normal',
    'ibm-plex-sans-latin-600-normal',
    'ibm-plex-sans-latin-400-normal',
  ];
  return {
    name: 'promptspend-font-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return undefined;
        const tags = [];
        for (const face of faces) {
          const file = Object.keys(bundle).find(
            (name) => name.startsWith(`assets/${face}-`) && name.endsWith('.woff2'),
          );
          if (!file) continue;
          tags.push({
            tag: 'link',
            attrs: {
              rel: 'preload',
              as: 'font',
              type: 'font/woff2',
              crossorigin: '',
              href: `${base}${file}`,
            },
            injectTo: 'head-prepend' as const,
          });
        }
        return tags;
      },
    },
  };
}

/**
 * Where this build will actually be served from, with no trailing slash.
 *
 * Everything a search engine or a social card reads has to be an *absolute*
 * URL, and there is no way to derive one at runtime from a static page. So it
 * is declared once here and substituted into the canonical link, the Open Graph
 * tags, the structured data, `robots.txt`, `sitemap.xml` and the Pages `CNAME`.
 *
 * Default is the GitHub Pages project URL. Set the repository variable
 * `SITE_URL` to `https://promptspend.com` at the domain cutover and every one of
 * those follows — see docs/DOMAINS.md.
 */
const siteUrl = ((process.env.SITE_URL ?? '').trim() || 'https://andrewavery7.github.io/promptspend').replace(
  /\/+$/,
  '',
);

/**
 * Crawl and hosting files, generated rather than committed.
 *
 * A committed `robots.txt` carrying the old domain is worse than none at all —
 * it points crawlers at a sitemap that is not there. Generating it from
 * `siteUrl` makes that failure impossible.
 *
 * `sitemap.xml` is **not** emitted here. It has to list the ~160 model,
 * provider and comparison pages, and those are written after this build by
 * `scripts/build-pages.ts`, which is also where the sitemap is produced.
 */
function seoAssets(url: string): Plugin {
  const host = new URL(url).hostname;
  // GitHub Pages takes the custom domain from a CNAME file in the artifact.
  // Emitting one while still deploying to github.io would break the live site,
  // so it appears only once SITE_URL names a domain of our own.
  // Matched as a domain, not a suffix. `endsWith('github.io')` is also true of
  // `notgithub.io`, which is a different owner entirely — the check has to be
  // the host itself or something below it.
  const isCustomDomain = !(host === 'github.io' || host.endsWith('.github.io'));

  return {
    name: 'promptspend-seo-assets',
    apply: 'build',
    generateBundle() {
      // `llms.txt` has no robots.txt directive of its own, so it is named in a
      // comment. Costs nothing, and it is where somebody looks first.
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `# ${host}\n# Machine-readable index for assistants: ${url}/llms.txt\n\nUser-agent: *\nAllow: /\nDisallow: /mobile-turnstile.html\nDisallow: /*?m=\n\nSitemap: ${url}/sitemap.xml\n`,
      });
      this.emitFile({
        type: 'asset',
        fileName: 'build.json',
        source: `${JSON.stringify({ revision: process.env.GITHUB_SHA ?? 'local' })}\n`,
      });

      if (isCustomDomain) {
        this.emitFile({ type: 'asset', fileName: 'CNAME', source: `${host}\n` });
      }
    },
  };
}

/**
 * The public Receipt contract, emitted from the same source the copy button
 * imports. Keeping the plain-text and JSON artifacts in the build avoids a
 * second hand-maintained prompt that can quietly drift from what users see.
 */
function receiptAssets(): Plugin {
  return {
    name: 'promptspend-receipt-assets',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'receipt/instructions.txt',
        source: `${renderReceiptInstructions()}\n`,
      });
      this.emitFile({ type: 'asset', fileName: 'receipt/spec.json', source: renderReceiptSpecJson() });
    },
  };
}

/**
 * Build the Content Security Policy from the same configuration the app reads.
 *
 * GitHub Pages cannot set response headers, so the policy lives in a meta tag —
 * and a hand-maintained meta tag would drift from `VITE_ALERTS_API` the first
 * time the API moved, producing a site that silently cannot reach its own
 * backend. Generating it here means the origin is declared once.
 *
 * `connect-src` is the line that matters. It is what stops a compromised
 * dependency posting a pasted prompt somewhere, so it opens for the alerts API
 * (and Turnstile with it) and Google Analytics' tag and collection hosts, and
 * nothing else. The Cloudflare
 * beacon needs no exception here: it reports to the site's own `/cdn-cgi/rum`.
 * Google Analytics does (owner decision 2026-10-06), and that is a real cost:
 * a script that got onto the page could post to an analytics account of its
 * own. PromptSpend's own code hands Google only the page fields, minus an
 * alert link's private key (`src/lib/analytics/ga.ts`), and `check:csp` holds
 * the list to exactly these hosts.
 */
function contentSecurityPolicy(alertsApi: string): Plugin {
  return {
    name: 'promptspend-csp',
    transformIndexHtml(html) {
      const api = alertsApi;
      // Google's hosts appear here only while Google Analytics is running
      // (`GOOGLE_ANALYTICS_ENABLED`); while it is paused the policy names none.
      // Ahrefs Web Analytics (2026-11-28) loads from and reports to one host.
      // Microsoft Clarity (2026-11-29) loads from and reports to *.clarity.ms
      // and syncs through c.bing.com (src/lib/analytics/clarity.ts).
      const connect = [
        "'self'",
        api,
        AHREFS_ORIGIN,
        ...CLARITY_POLICY_ORIGINS,
        // Meta Pixel and LinkedIn Insight Tag (2026-11-29; src/lib/analytics/ad-pixels.ts).
        ...AD_PIXEL_CONNECT_ORIGINS,
        ...GA_POLICY_SCRIPT_ORIGINS,
        ...GA_POLICY_COLLECT_ORIGINS,
      ].filter(Boolean);
      const script = [
        "'self'",
        WEB_ANALYTICS_SCRIPT_ORIGIN,
        AHREFS_ORIGIN,
        ...CLARITY_POLICY_ORIGINS,
        ...AD_PIXEL_SCRIPT_ORIGINS,
        ...GA_POLICY_SCRIPT_ORIGINS,
      ];
      const frame = ["'none'"];
      // The Receipt uses a stylesheet and no style attributes, so it can carry
      // a stricter policy than the calculator, whose charts use inline geometry.
      const style = html.includes('data-page="receipt"') ? "'self'" : "'self' 'unsafe-inline'";

      if (api) {
        // Turnstile is permitted whenever an API exists, because whether it is
        // *required* is a runtime answer from GET /v1/config that the build
        // cannot know. Permitting a script is not loading it: a deployment
        // with Turnstile switched off never fetches this origin.
        script.push(TURNSTILE_ORIGIN);
        connect.push(TURNSTILE_ORIGIN);
        frame[0] = TURNSTILE_ORIGIN;
      }

      const policy = [
        "default-src 'self'",
        `script-src ${script.join(' ')}`,
        `style-src ${style}`,
        // launchnest.io for the footer's LaunchNest badge alone (approved
        // 2026-10-05; their verifier refuses a self-hosted copy),
        // wellknown.network for the footer's live MCP status badge alone
        // (approved 2026-11-02; a copy would freeze its status), and Google
        // Analytics' hosts for the image fallback `gtag.js` reports through
        // when a browser cannot send a beacon. promptspend.dev is this
        // project's own developer hub, which relays the live mcptry badge so
        // visitors never contact mcptry.com.
        `img-src ${["'self'", 'data:', 'https://launchnest.io', 'https://wellknown.network', 'https://promptspend.dev', ...CLARITY_POLICY_ORIGINS, ...AD_PIXEL_IMG_ORIGINS, ...GA_POLICY_SCRIPT_ORIGINS, ...GA_POLICY_COLLECT_ORIGINS].join(' ')}`,
        "font-src 'self'",
        `connect-src ${connect.join(' ')}`,
        `frame-src ${frame.join(' ')}`,
        "worker-src 'self'",
        "manifest-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        // The alerts form submits with fetch, never a native form POST, so
        // nothing legitimate needs this — which makes it a clean way to stop a
        // compromised script exfiltrating by building a form.
        "form-action 'none'",
        "object-src 'none'",
      ].join('; ');

      // `replaceAll`, not `replace`. With a string pattern `replace` substitutes
      // only the first match, and the first one used to be inside the comment
      // above the meta tag in index.html — so the comment received the policy
      // and the tag shipped the literal placeholder. A CSP that silently fails
      // to apply is worse than no CSP, because everything still looks right.
      if (!html.includes(CSP_PLACEHOLDER)) {
        throw new Error(
          `index.html has no ${CSP_PLACEHOLDER} placeholder — the Content Security Policy would ship empty.`,
        );
      }
      if (!html.includes(SITE_URL_PLACEHOLDER)) {
        throw new Error(
          `index.html has no ${SITE_URL_PLACEHOLDER} placeholder — canonical and Open Graph URLs would ship relative.`,
        );
      }
      if (!html.includes(MODEL_COUNT_PLACEHOLDER) && !html.includes('data-page="receipt"')) {
        throw new Error(
          `index.html has no ${MODEL_COUNT_PLACEHOLDER} placeholder — the title and description would ship a ` +
            'hand-written model count, which is the one that goes stale without anybody reading it.',
        );
      }
      return html
        .replaceAll(CSP_PLACEHOLDER, policy)
        .replaceAll(SITE_URL_PLACEHOLDER, siteUrl)
        .replaceAll(MODEL_COUNT_PLACEHOLDER, String(primaryModelCount()));
    },
  };
}

/**
 * This file's own directory.
 *
 * Not `process.cwd()`: the dev server is often launched from somewhere else
 * with the project passed as an argument, and then `.env.local` is looked for
 * in the wrong place and silently not found. The config's location is the one
 * thing that is always right.
 */
const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  // `loadEnv` rather than `process.env` directly, because the client reads
  // `import.meta.env.VITE_ALERTS_API` — which Vite resolves from .env files as
  // well as the environment. Reading only `process.env` here would mean a
  // `.env.local` configured the client and not the policy, producing a dev
  // build whose own API calls its CSP blocks. One source, both consumers.
  const env = loadEnv(mode, projectRoot, 'VITE_');
  const alertsApi = (env.VITE_ALERTS_API ?? '').replace(/\/+$/, '');
  const buildTime = buildTimeChrome();

  return {
    base,
    define: {
      __PS_FRESHNESS__: JSON.stringify(buildTime.freshness),
      __PS_TICKER_HTML__: JSON.stringify(buildTime.tickerHtml),
      // Not in tests, whose catalogs are made up.
      __PS_RECEIPT_EXAMPLE__: JSON.stringify(mode === 'test' ? null : buildTime.receiptExample),
      __PS_NEWEST_MODELS__: JSON.stringify(mode === 'test' ? null : buildTime.newestModels),
    },
    // Pin both to this file's directory for the same reason.
    root: projectRoot,
    envDir: projectRoot,
    plugins: [
      react(),
      contentSecurityPolicy(alertsApi),
      seoAssets(siteUrl),
      receiptAssets(),
      preloadHeaderFonts(),
      homeShell(mode === 'test' ? null : buildTime.homeShellHtml, buildTime.receiptShellHtml),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    // The live site sends this header on every file, and the bill checker's sealed frame
    // needs it: a frame with no origin of its own loads our script as an outsider would.
    preview: { cors: { origin: '*' } },
    build: {
      target: 'es2022',
      // Source maps are ~4 MB and publishing them ships the whole codebase twice
      // over — once minified, once not — to every visitor's browser tools. The
      // source is on GitHub for anyone who wants to read it. Set
      // SOURCEMAP=1 locally when you actually need to debug a production build.
      sourcemap: process.env.SOURCEMAP === '1',
      // The tokenizer chunk is deliberately large and deliberately lazy, so the
      // generic warning is noise. `npm run check:budget` enforces the limit that
      // actually matters — the size of the initial payload.
      chunkSizeWarningLimit: 4096,
      // `scripts/build-pages.ts` reads the manifest to find the hashed file names
      // of the header script and its stylesheets, which it links from every
      // generated page, and removes the manifest from the published site.
      manifest: true,
      rollupOptions: {
        input: {
          app: resolve(projectRoot, 'index.html'),
          receipt: resolve(projectRoot, 'receipt/index.html'),
          // Not a page: the live header for the generated pages.
          siteHeader: resolve(projectRoot, 'src/chrome/site-header.tsx'),
          // Not a page either: the token counter's counting, loaded by /token-counter/.
          tokenCounter: resolve(projectRoot, 'src/chrome/token-counter.ts'),
          claudeCalculator: resolve(projectRoot, 'src/chrome/claude-calculator.ts'),
          // The image estimator's recalculation, loaded by the /images/ pages.
          imageEstimator: resolve(projectRoot, 'src/chrome/image-estimator.ts'),
          // The video estimator's recalculation, loaded by the /video/ pages.
          videoEstimator: resolve(projectRoot, 'src/chrome/video-estimator.ts'),
          // The monthly bills on /speech-to-text/, /text-to-speech/ and /reranking/.
          unitPriceCalculator: resolve(projectRoot, 'src/chrome/unit-price-calculator.ts'),
          // Copy buttons beside citations and snippets, loaded by /price-index/.
          copyButton: resolve(projectRoot, 'src/chrome/copy-button.ts'),
          // The bill checker's page script, loaded by /check-a-bill/.
          billCheck: resolve(projectRoot, 'src/chrome/bill-check.ts'),
        },
      },
    },
    // The worker that counts tokens, and the script inside the bill checker's sealed
    // frame, built apart so it shares no file with the calculator. Each vocabulary is a file of its own, fetched
    // only when a model needs it. The names say what they are, because the size
    // check (scripts/check-bundle-budget.ts) sorts files by name.
    worker: {
      format: 'es',
      rollupOptions: {
        output: {
          entryFileNames: ({ facadeModuleId }) =>
            facadeModuleId?.includes('bill-frame')
              ? 'assets/bill-frame-[hash].js'
              : 'assets/tokenizer-worker-[hash].js',
          chunkFileNames: 'assets/tokenizer-[name]-[hash].js',
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      include: [
        'src/**/*.test.ts',
        'src/**/*.test.tsx',
        'scripts/**/*.test.ts',
        'packages/core/src/**/*.test.ts',
        'github-action/**/*.test.ts',
        'tools/site-audit/**/*.test.ts',
      ],
      coverage: {
        provider: 'v8',
        // Components and state orchestration were excluded, which meant the
        // coverage number described only the code that was already the most
        // carefully tested. Thresholds are set at roughly today's level so the
        // number can only go up; the engine and pipeline are held much higher
        // because that is where a silent error costs the most.
        // `src/lib/engine` is only a re-export of packages/core, so the cost
        // engine's real implementation has to be measured where it lives or the
        // 90% gate below is checking a one-line file.
        include: [
          'src/lib/**/*.ts',
          'src/state/**/*.ts',
          'src/components/**/*.tsx',
          'scripts/lib/**/*.ts',
          'packages/core/src/**/*.ts',
          // The audit's logic, not its CLI: the same split as scripts/ and scripts/lib/.
          'tools/site-audit/lib/**/*.ts',
        ],
        exclude: ['**/*.test.ts', '**/*.test.tsx'],
        thresholds: {
          lines: 70,
          statements: 70,
          functions: 75,
          branches: 70,
          'src/lib/engine/**': { lines: 90, statements: 90, functions: 90, branches: 80 },
          'packages/core/src/engine/**': { lines: 90, statements: 90, functions: 90, branches: 80 },
          'scripts/lib/**': { lines: 90, statements: 90, functions: 90, branches: 80 },
        },
      },
    },
  };
});
