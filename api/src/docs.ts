/**
 * The developer hub at the .dev apex.
 *
 * `docs/DOMAINS.md` sets one rule for this domain: it never hosts a copy of the
 * .com content. Two hosts serving the same words compete with each other and
 * split whatever either earns. So this page documents the API and nothing else,
 * links across to the calculator, and canonicalises to itself.
 *
 * Same discipline as the generated pages on .com: no script of its own, one
 * stylesheet served from this Worker, and a policy tight enough to say so.
 */
import { DATA_LICENSE } from '../../src/lib/license';
import { ERROR_CODES } from './http';
import { API_PER_MINUTE, MCP_PER_MINUTE } from './limits';
import { PRICE_FIELDS } from './openapi';
import { HUB_AHREFS_VERIFICATION, TRACKING_SCRIPT_PATH } from './tracking';

export const DOCS_CSS = `:root{color-scheme:light dark;--bg:#ebeff5;--surface:#fff;--ink:#15181d;--muted:#5f6b78;--border:#dce2eb;--accent:#2456e6;--code:#f4f6fa}
@media (prefers-color-scheme:dark){:root{--bg:#0b0e14;--surface:#121722;--ink:#e9ecf2;--muted:#93a0b4;--border:#27303f;--accent:#7c9dff;--code:#1a2130}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%}
.wrap{max-width:56rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
a{color:var(--accent)}
h1{font-size:clamp(1.8rem,1.2rem+2.4vw,2.6rem);line-height:1.1;margin:0 0 .5rem;letter-spacing:-.02em}
h2{font-size:1.25rem;margin:2.5rem 0 .75rem}
h3{font-size:1rem;margin:1.5rem 0 .35rem;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.lede{color:var(--muted);font-size:1.05rem;margin:0 0 2rem}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1.1rem 1.25rem;margin:0 0 1rem}
pre{background:var(--code);border:1px solid var(--border);border-radius:10px;padding:.9rem 1rem;overflow-x:auto;font-size:.86rem;line-height:1.5;margin:.5rem 0}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em}
p code,li code,td code{background:var(--code);padding:.1rem .35rem;border-radius:4px}
.tablewrap{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{text-align:left;padding:.55rem .7rem;border-bottom:1px solid var(--border);vertical-align:top}
th{color:var(--muted);font-weight:600;white-space:nowrap}
tbody tr:last-child td{border-bottom:0}
.muted{color:var(--muted)}
.tight-top{margin-top:0}
.tight-bottom{margin-bottom:0}
ul{padding-left:1.15rem}
.up{color:#17663a;font-weight:600;white-space:nowrap}
.down{color:#b3261e;font-weight:600;white-space:nowrap}
@media (prefers-color-scheme:dark){.up{color:#6fd39a}.down{color:#ff9a92}}
@media (max-width:640px){
thead{position:absolute;clip-path:inset(50%)}
tbody tr{display:block;padding:.6rem 0;border-bottom:1px solid var(--border)}
tbody tr:last-child{border-bottom:0}
tbody td{display:block;border:0;padding:.1rem 0}
}
.tabs{display:flex;flex-wrap:wrap;gap:0 .25rem}
.tabs input{position:absolute;opacity:0}
.tabs label{padding:.35rem .8rem;border:1px solid transparent;border-radius:8px;cursor:pointer;color:var(--muted)}
.tabs input:checked+label{border-color:var(--accent);color:var(--ink);font-weight:600}
.tabs input:focus-visible+label{outline:2px solid var(--accent);outline-offset:2px}
.tabs .panel{display:none;order:9;width:100%}
.tabs input:nth-of-type(1):checked~.panel:nth-of-type(1),.tabs input:nth-of-type(2):checked~.panel:nth-of-type(2),.tabs input:nth-of-type(3):checked~.panel:nth-of-type(3){display:block}
footer{margin-top:3rem;padding-top:1.25rem;border-top:1px solid var(--border);color:var(--muted);font-size:.88rem}
footer a{color:var(--muted)}
`;

const ENDPOINTS: [string, string][] = [
  ['GET /v1/models', 'Every model in full — rates, context window, tokenizer, capabilities, provenance.'],
  ['GET /v1/models/{id}', 'One model. 404 if the id is unknown.'],
  [
    'GET /v1/models/{id}/history',
    'Every recorded price change for one model, oldest first. Retired models included.',
  ],
  [
    'GET /v1/changes?since=YYYY-MM-DD',
    'What changed since a day, newest first. Without <code>since</code>, the last 30 days.',
  ],
  ['GET /v1/providers', 'Every provider, with how many models each publishes.'],
  [
    'GET /v1/prices',
    'Flat rows: one per model, with its rates, limits, source and confirmation date. <a href="#fields">Every field</a>.',
  ],
  ['GET /v1/prices.csv', 'The same rows as CSV, for a spreadsheet.'],
  ['GET /v1/health', 'Whether this API can currently read and validate the catalog.'],
  ['GET /badge/{id}.svg', 'An embeddable price badge for one model — current price and confirmation date.'],
  ['GET /badge/{id}.json', 'The same badge as a shields.io endpoint, for img.shields.io/endpoint?url=.'],
  ['GET /status', 'Whether each PromptSpend service is working right now, for a person to read.'],
  ['GET /openapi.json', 'OpenAPI 3.1 description of everything above.'],
  ['GET /llms.txt', 'The same, in the form an agent reads first.'],
  ['GET /sitemap.xml', 'The single indexable developer-hub URL.'],
  ['GET /style.css', 'The hub stylesheet.'],
];

/**
 * What changed in the API itself, newest first. Add a line in the pull request
 * that changes a response; the stability promise below rests on this list.
 */
const API_CHANGES: [string, string][] = [
  [
    '2026-12-29',
    'Added <code>/v1/changes</code>, <code>/v1/models/{id}/history</code> and <code>/status</code>. ' +
      'Price rows gained <code>source</code>, <code>needsReview</code>, <code>lastChanged</code> and ' +
      '<code>hasLongContextRates</code>, at the end of each row. Errors gained <code>code</code> and ' +
      '<code>docs</code>. Unknown parameters now come back as a warning. ETags follow the response body. ' +
      'A fair-use limit was published. The catalog’s license moved from MIT to CC BY 4.0, as the API’s ' +
      'answers had since 2026-10-30.',
  ],
  [
    '2026-12-17',
    'Price rows gained <code>specialty</code>, <code>basedOn</code>, <code>access</code> and <code>limitsEstimated</code>.',
  ],
  ['2026-08-02', 'Version 1 opened.'],
];

/** How long a removal is announced before it happens. */
const NOTICE_DAYS = 90;

/**
 * The .com site's share card, reused here rather than drawn twice. Keep the
 * `?v=` in step with `SITE_CARD_PATH` in `src/lib/seo/render.ts`: it is what
 * makes LinkedIn and X fetch a new card after the picture changes.
 */
export const SOCIAL_CARD_PATH = '/social-card.png?v=b75d1de1';

/**
 * Who publishes the hub, for search engines. It names the same organization as
 * the .com home page (same `@id`, logo and profiles), so the two hosts read as
 * one publisher rather than two strangers, and describes this page as that
 * organization's API. No ratings, no reviews, nothing that is not plainly true.
 */
function organizationJsonLd(origin: string, siteOrigin: string): string {
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${siteOrigin}/#organization`,
        name: 'PromptSpend',
        url: `${siteOrigin}/`,
        logo: `${siteOrigin}/icon-512.png`,
        email: 'info@promptspend.com',
        sameAs: [
          'https://www.linkedin.com/company/promptspend/',
          'https://github.com/AndrewAvery7/promptspend',
          'https://www.npmjs.com/package/@promptspend/mcp',
          'https://marketplace.visualstudio.com/items?itemName=promptspend.promptspend',
          'https://open-vsx.org/extension/promptspend/promptspend',
          'https://apps.apple.com/app/id6800386428',
          'https://play.google.com/store/apps/details?id=com.promptspend.app',
        ],
      },
      {
        '@type': 'WebAPI',
        '@id': `${origin}/#api`,
        name: 'PromptSpend Pricing API',
        url: `${origin}/`,
        description:
          'Free, keyless JSON API for current LLM API prices, re-checked against the vendors every morning.',
        documentation: `${origin}/openapi.json`,
        termsOfService: `${origin}/#license`,
        provider: { '@id': `${siteOrigin}/#organization` },
      },
    ],
  };
  // `<` escaped so nothing in the data can close the script element early.
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}

export function docsPage(origin: string, siteOrigin: string): string {
  const rows = ENDPOINTS.map(
    ([endpoint, description]) =>
      `            <tr><td><code>${endpoint}</code></td><td class="muted">${description}</td></tr>`,
  ).join('\n');
  const typeOf = (type: string | string[]) => (Array.isArray(type) ? type.join(' or ') : type);
  const fields = Object.entries(PRICE_FIELDS)
    .map(
      ([name, field]) =>
        `            <tr><td><code>${name}</code></td><td class="muted">${typeOf(field.type)}</td><td class="muted">${field.description}</td></tr>`,
    )
    .join('\n');
  const errors = Object.entries(ERROR_CODES)
    .map(
      ([code, { status, meaning }]) =>
        `            <tr><td>${status}</td><td><code>${code}</code></td><td class="muted">${meaning}</td></tr>`,
    )
    .join('\n');
  const changes = API_CHANGES.map(
    ([date, what]) => `          <li><strong>${date}</strong>: ${what}</li>`,
  ).join('\n');
  const escaped = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>PromptSpend Pricing API — free, keyless LLM price data</title>
    <meta name="description" content="A free, keyless, CORS-open JSON API for current LLM API prices, re-checked against the vendors every morning. OpenAPI described, CC BY 4.0." />
    <meta name="color-scheme" content="light dark" />
    <link rel="canonical" href="${origin}/" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="PromptSpend" />
    <meta property="og:url" content="${origin}/" />
    <meta property="og:title" content="PromptSpend Pricing API" />
    <meta property="og:description" content="Free, keyless JSON API for current LLM API prices. Re-checked every morning; every row shows its source." />
    <meta property="og:image" content="${siteOrigin}${SOCIAL_CARD_PATH}" />
    <meta property="og:image:width" content="1280" />
    <meta property="og:image:height" content="640" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="PromptSpend Pricing API" />
    <meta name="twitter:description" content="Free, keyless JSON API for current LLM API prices. Re-checked every morning; every row shows its source." />
    <meta name="twitter:image" content="${siteOrigin}${SOCIAL_CARD_PATH}" />
    <script type="application/ld+json">${organizationJsonLd(origin, siteOrigin)}</script>
    <meta name="ahrefs-site-verification" content="${HUB_AHREFS_VERIFICATION}" />
    <link rel="stylesheet" href="/style.css" />
    <script src="${TRACKING_SCRIPT_PATH}" async></script>
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 26'%3E%3Crect x='1.5' y='1.5' width='23' height='23' rx='6' fill='none' stroke='%232456E6' stroke-width='2'/%3E%3Cpath d='M7 9.5h12M7 13.5h8M7 17.5h10' stroke='%232456E6' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E" />
  </head>
  <body>
    <div class="wrap">
      <main>
        <h1>PromptSpend Pricing API</h1>
        <p class="lede">
          Current published API prices for every language model this catalog tracks, as JSON. No key and
          no account. Re-checked against every vendor each morning, and every row tells you
          where its number came from and when it was last confirmed.
        </p>

        <div class="card">
          <p class="tight-top"><strong>Try it</strong></p>
          <div class="tabs">
            <input type="radio" name="lang" id="lang-curl" checked /><label for="lang-curl">curl</label>
            <input type="radio" name="lang" id="lang-js" /><label for="lang-js">JavaScript</label>
            <input type="radio" name="lang" id="lang-py" /><label for="lang-py">Python</label>
            <div class="panel"><pre><code>curl "${origin}/v1/prices?provider=anthropic&amp;status=current"</code></pre></div>
            <div class="panel"><pre><code>const response = await fetch("${origin}/v1/prices?provider=anthropic&amp;status=current");
if (!response.ok) throw new Error((await response.json()).code);
const { prices } = await response.json();
for (const m of prices) console.log(m.displayName, m.input, m.output, m.lastVerified);</code></pre></div>
            <div class="panel"><pre><code>import json, urllib.request

request = urllib.request.Request(
    "${origin}/v1/prices?provider=anthropic&amp;status=current",
    headers={"User-Agent": "my-cost-report/1.0"},
)
with urllib.request.urlopen(request) as response:
    for m in json.load(response)["prices"]:
        print(m["displayName"], m["input"], m["output"], m["lastVerified"])</code></pre></div>
          </div>
          <p class="muted tight-bottom">
            See the live answer:
            <a href="/v1/prices?provider=anthropic&amp;status=current" target="_blank" rel="noopener">that request</a>,
            <a href="/v1/changes" target="_blank" rel="noopener">what changed in the last 30 days</a>, or
            <a href="/v1/models/claude-opus-5/history" target="_blank" rel="noopener">one model’s price history</a>.
            It works from a browser on any site too: CORS is open on every endpoint.
          </p>
        </div>

        <h2>Endpoints</h2>
        <div class="card tablewrap">
          <table>
            <thead><tr><th>Endpoint</th><th>Returns</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        <p class="muted">
          <code>/v1/models</code>, <code>/v1/prices</code> and <code>/v1/prices.csv</code> all accept
          <code>?provider=</code>, <code>?status=</code> and <code>?aliases=include</code>.
          Routing aliases are excluded by default, so one purchasable model is never counted twice.
          <code>/v1/changes</code> accepts <code>?since=</code>, <code>?provider=</code> and
          <code>?change=</code>; use <code>change=price</code> for vendor repricing alone, because a
          <code>correction</code> is this catalog fixing its own misreading. A parameter an endpoint does not
          have is ignored, and the answer says so in <code>warnings</code> and <code>X-PromptSpend-Warning</code>.
        </p>

        <h2 id="fields">Fields of a price row</h2>
        <div class="card tablewrap">
          <table>
            <thead><tr><th>Field</th><th>Type</th><th>Meaning</th></tr></thead>
            <tbody>
${fields}
            </tbody>
          </table>
        </div>

        <h2>What a price means</h2>
        <ul>
          <li>All rates are <strong>USD per 1,000,000 tokens</strong>.</li>
          <li>Standard tier, global endpoint, list price. Regional and data-residency premiums, priority
              tiers, server-side tool fees and negotiated discounts are <em>not</em> included.</li>
          <li><code>longContext</code>, where present, replaces the base rates for a request above its
              threshold — the <em>whole</em> request, not just the excess.</li>
          <li><code>batchDiscount</code> is a multiplier: <code>0.5</code> means half price. When it is
              missing, no batch rate is on file; <code>noBatchDiscount: true</code> is what says the vendor
              offers none.</li>
          <li><code>noCachedInputPrice: true</code> means the vendor's own price table shows no cached-input
              price for the model: not published, which is not the same as free.</li>
          <li><code>capabilityIndex</code> is a rough estimate and is absent when unscored. Do not
              substitute a number for a missing one.</li>
          <li><code>specialty</code> marks a specialized model sold for one field (<code>healthcare</code>,
              <code>legal</code>, <code>life-sciences</code>, <code>cybersecurity</code>; a later group may add a
              value), with <code>access</code> saying who can use it and <code>basedOn</code> naming the general
              model it is based on, when known. Never suggest one as a swap for a general-purpose model, or the
              other way round.</li>
        </ul>

        <h2>Freshness</h2>
        <p>
          Every answer read from the catalog carries <code>X-PromptSpend-Generated-At</code>, and list bodies repeat it as
          <code>generatedAt</code>. The two history endpoints give the last day they cover as
          <code>through</code>. Send an answer’s <code>ETag</code> back as <code>If-None-Match</code> and you get an
          empty 304 until the body really differs. Responses are cached for five minutes at the edge. If the origin is
          unreachable, a retained copy is served with <code>X-PromptSpend-Stale: true</code>. The same warning
          appears when the daily sync is degraded or the catalog exceeds its 48-hour ceiling. Stale responses
          require revalidation, and <code>/v1/health</code> returns 503 until freshness recovers.
        </p>
        <p>
          Per model, <code>provenance.source</code> says what <code>provenance.lastVerified</code> means. With
          <code>vendor</code>, it is the day the price was last read on the vendor's own page. With any other
          source it is only the day that community feed last listed the model: seen, not verified.
          <code>provenance.lastChanged</code> is when the published rate last actually moved.
          <code>provenance.needsReview</code> means two independent sources disagreed and a human has not
          adjudicated yet — treat those rows with suspicion, which is why they are flagged rather than
          hidden.
        </p>
        <p>
          <code>lastChanged</code> is <strong>absent</strong> until a rate is observed to move. This
          catalog's recorded history begins on 2026-08-01, and only models whose rate has actually changed
          since then carry the field; a field that quietly reported the last sync instead would say
          "changed today" every morning, which is the one failure a provenance API cannot afford. Treat its
          absence as "no change on record", never as "unknown freshness": <code>lastVerified</code>
          answers that question, and it is always present. For which models have moved lately, ask
          <a href="/v1/changes?change=price">/v1/changes?change=price</a>.
        </p>
        <p>
          "Moved" is narrower than "differs", and the difference is the point. A rate going from absent to
          a value means this catalog started tracking a tier the vendor was already offering — coverage,
          not a price change. A rate that changes in the same run its source URL changes is a correction:
          we had been reading the wrong page. Neither stamps <code>lastChanged</code>. Only a different
          number from the same source does.
        </p>

        <h2 id="errors">Errors</h2>
        <p>
          Every error is JSON: <code>error</code> is a sentence for a person and may be reworded,
          <code>code</code> is for your program and will not change.
        </p>
        <div class="card tablewrap">
          <table>
            <thead><tr><th>Status</th><th>Code</th><th>Meaning</th></tr></thead>
            <tbody>
${errors}
            </tbody>
          </table>
        </div>

        <h2 id="limits">Fair use</h2>
        <p>
          ${API_PER_MINUTE} requests a minute from one address to <code>/v1/</code>, and ${MCP_PER_MINUTE} calls a minute to
          <code>/mcp</code>, where many people share an assistant’s servers. Past that the answer is a 429 with
          <code>Retry-After</code>. The counts are approximate and kept for a minute. Prices are rebuilt once a day,
          so fetching everything once and keeping it is always enough. Need more?
          <!--email_off--><a href="mailto:info@promptspend.com">Write to us</a><!--/email_off-->.
        </p>

        <h2 id="stability">What will not change under you</h2>
        <ul>
          <li>Within version 1, fields and endpoints are added but never removed or renamed, and a field keeps
              its meaning and its type. New CSV columns go at the end.</li>
          <li>New values can appear in <code>provider</code>, <code>specialty</code> and <code>change</code>. Treat one you
              do not know as unknown, not as an error.</li>
          <li>If something ever has to go, it is listed below at least ${NOTICE_DAYS} days before it does.</li>
        </ul>
        <h3>API changelog</h3>
        <ul>
${changes}
        </ul>
        <p class="muted">Is it down, or is it you? <a href="/status">Service status</a>.</p>

        <h2>Example</h2>
        <pre><code>$ curl -s ${origin}/v1/models/claude-opus-5 | jq '{id, pricing, provenance}'
{
  "id": "claude-opus-5",
  "pricing": {
    "input": 5,
    "output": 25,
    "cachedInput": 0.5,
    "cacheWrite": 6.25,
    "batchDiscount": 0.5
  },
  "provenance": {
    "source": "vendor",
    "lastVerified": "2026-08-01",
    "verifiedUrl": "https://platform.claude.com/docs/en/about-claude/pricing"
  }
}</code></pre>

        <h2>Embed a price badge</h2>
        <p>
          <img src="/badge/claude-opus-5.svg" alt="claude-opus-5 price" />
        </p>
        <p>
          One image, no build step. The date shown is the day that price was last confirmed against its
          source, not the day the badge happened to render — this Worker sends
          <code>Cache-Control: no-cache</code>, so GitHub's Camo proxy revalidates on every fetch instead of
          serving a cached image with yesterday's date on it.
        </p>
        <pre><code>[![claude-opus-5 price](${origin}/badge/claude-opus-5.svg)](${origin}/)</code></pre>
        <p class="muted">
          Swap <code>claude-opus-5</code> for any id from <a href="/v1/models">/v1/models</a>. An id this
          catalog does not track still renders — a plain gray "model not found" badge, never a broken image.
        </p>
        <p>
          Prefer shields.io's own badge styles (flat-square, for-the-badge, plastic)? Point its
          <a href="https://shields.io/badges/endpoint-badge">endpoint badge</a> at the JSON instead of the SVG:
        </p>
        <pre><code>![price](https://img.shields.io/endpoint?url=${encodeURIComponent(`${origin}/badge/claude-opus-5.json`)})</code></pre>

        <h2>Inside a coding agent</h2>
        <p>
          The same data, as an MCP server. Every price it returns carries the source and the date it
          was last confirmed, and disputed prices are marked rather than quietly resolved &mdash;
          which matters more to a model than to a person. Someone reading this page can see the
          interface around a number and judge it. A model handed a bare figure repeats it with
          whatever confidence the sentence implies.
        </p>
        <pre><code>$ claude mcp add promptspend -- npx -y @promptspend/mcp</code></pre>
        <p>
          Or with nothing to install: the same server is hosted at
          <code>${origin}/mcp</code>. Add that URL as a custom connector in Claude.ai or ChatGPT,
          or in Claude Code:
        </p>
        <pre><code>$ claude mcp add --transport http promptspend ${origin}/mcp</code></pre>
        <p>
          Three tools, deliberately. <code>estimate_cost</code> is the one a price lookup cannot
          provide: it runs this site's own cost engine, so it accounts for conversation history
          compounding, cache writes costing more than input, long-context tiers and reasoning
          tokens &mdash; and cannot report a number that disagrees with
          <a href="${siteOrigin}/">the calculator</a>, because it is the same code.
        </p>
        <p>
          <code>get_price</code> also takes <code>as_of</code>, a past date, and answers from the
          <a href="${siteOrigin}/data/price-history.csv">published price history</a>; a later
          correction comes back with the figure. <code>estimate_cost</code> also takes
          <code>usage</code>, measured token totals such as a month from a usage export.
        </p>
        <p>
          The same tools come as an
          <a href="https://github.com/AndrewAvery7/promptspend/tree/main/skills">Agent Skill</a>,
          which costs context only when a price question comes up, and there is a
          <a href="https://github.com/AndrewAvery7/promptspend/tree/main/github-action">GitHub check</a>
          that fails a build when a model your code calls changes price or is retired.
        </p>
        <p>
          <strong>It adds about 897 tokens to your context per turn.</strong> Tool definitions load
          into every message for as long as a server is connected, so that figure is budgeted,
          checked in CI, and published here rather than left for you to discover.
          <a href="https://github.com/AndrewAvery7/promptspend/tree/main/mcp">Source and the measurement.</a>
        </p>

        <h2 id="license">License and terms</h2>
        <p>
          The data is <a href="${DATA_LICENSE.url}" rel="license">${DATA_LICENSE.name}</a>: use it for anything,
          including commercially, and credit PromptSpend wherever you show or republish it. Copy either line:
        </p>
        <pre><code>${DATA_LICENSE.credit}</code></pre>
        <pre><code>${escaped(DATA_LICENSE.creditHtml)}</code></pre>
        <ul>
          <li>A price badge carries its own credit. Using the numbers inside your own tools, where nobody else
              sees them, needs no credit line.</li>
          <li>The code is <a href="https://github.com/AndrewAvery7/promptspend/blob/main/LICENSE">MIT</a>.</li>
          <li>No SLA. It is a Cloudflare Worker in front of a static file, which is about as reliable as
              free gets, but do not put it in a payment path.</li>
          <li><strong>These are list prices, not a quote.</strong> Check the vendor before you commit money
              to a number. Every row links to where it came from for exactly that reason.</li>
        </ul>

        <h2>Prefer a calculator?</h2>
        <p>
          <a href="${siteOrigin}/">promptspend.com</a> costs a real workload across every model in this
          catalog, and publishes a page per model at
          <a href="${siteOrigin}/models/">${siteOrigin.replace(/^https:\/\//, '')}/models/</a>.
        </p>
        <p>
          On a phone? The same catalog runs in free native apps for
          <a href="https://apps.apple.com/app/id6800386428">iPhone and iPad</a> and
          <a href="https://play.google.com/store/apps/details?id=com.promptspend.app">Android</a>.
          <a href="${siteOrigin}/app/">About the apps.</a>
        </p>
      </main>
      <footer>
        <p>
          <a href="${siteOrigin}/">Calculator</a> &middot;
          <a href="${siteOrigin}/app/">iPhone &amp; Android apps</a> &middot;
          <a href="/openapi.json">OpenAPI</a> &middot;
          <a href="/llms.txt">llms.txt</a> &middot;
          <a href="/status">Status</a> &middot;
          <a href="https://github.com/AndrewAvery7/promptspend">Source</a> &middot;
          <!--email_off--><a href="mailto:info@promptspend.com">info@promptspend.com</a><!--/email_off-->
        </p>
      </footer>
    </div>
  </body>
</html>
`;
}

/** The agent-readable summary. Deliberately short: it is an index, not a manual. */
export function llmsTxt(origin: string, siteOrigin: string): string {
  return `# PromptSpend Pricing API

> Free, keyless, CORS-open JSON API for current large-language-model API prices.
> Re-checked against every vendor each morning. All rates are USD per 1,000,000
> tokens, standard tier, global endpoint, list price.

## Endpoints

- [All models](${origin}/v1/models): full catalog — rates, context window, tokenizer, capabilities, provenance
- [One model](${origin}/v1/models/claude-opus-5): a single entry by id
- [Providers](${origin}/v1/providers): every provider with a model count
- [Flat prices](${origin}/v1/prices): one row per model with rates, limits, source, confirmation date and review flag
- [Prices as CSV](${origin}/v1/prices.csv): the same rows, RFC 4180
- [Changes](${origin}/v1/changes): what moved in the last 30 days, newest first; \`?since=YYYY-MM-DD\`, \`?change=price\` for vendor repricing alone
- [One model's history](${origin}/v1/models/claude-opus-5/history): every recorded change, oldest first
- [Health](${origin}/v1/health): whether the catalog is readable and valid
- [Price badge](${origin}/badge/claude-opus-5.svg): embeddable SVG, price and confirmation date, per model id
- [Price badge as shields.io endpoint](${origin}/badge/claude-opus-5.json): same data, for img.shields.io/endpoint
- [OpenAPI 3.1](${origin}/openapi.json): machine-readable description of all of the above

## Filters

\`?provider=anthropic\`, \`?status=current\`, \`?aliases=include\`. Routing aliases are
excluded by default so one purchasable model is not counted twice.

## Caveats

- List prices only. Regional premiums, priority tiers, server-side tool fees and
  negotiated discounts are excluded.
- \`provenance.needsReview\` marks rows where two sources disagreed and no human has
  adjudicated. Do not present those as settled.
- \`capabilityIndex\` is a rough estimate and may be absent. Absent means unscored;
  do not substitute a number.
- \`specialty\` marks a specialized model (\`healthcare\`, \`legal\`, \`life-sciences\`,
  \`cybersecurity\`), with \`access\` and \`basedOn\`. Never suggest one as a swap for a
  general-purpose model, or the other way round.
- No SLA. Fair use: ${API_PER_MINUTE} requests a minute per address, then 429 with Retry-After.

## License

Data: ${DATA_LICENSE.name} (${DATA_LICENSE.url}). Use it for anything,
including commercially, and credit PromptSpend where you show it:
"${DATA_LICENSE.credit}". Code: MIT.

## MCP server

\`npx -y @promptspend/mcp\` exposes this catalog to Claude Code, Grok Build and
Windsurf. Three tools; every price carries its source and confirmation date, and
disputed prices are marked. \`estimate_cost\` runs the calculator's own engine, so
it accounts for compounding conversation history, cache writes and long-context
tiers rather than returning a rate to multiply by hand. Adds ~897 tokens of
context per turn, measured and budgeted.

Hosted, no install: \`${origin}/mcp\` (MCP Streamable HTTP, stateless, no key).
Add it as a custom connector in Claude.ai or ChatGPT.

\`get_price\` takes \`as_of\` (YYYY-MM-DD) for the rate published on a past day,
from ${siteOrigin}/data/price-history.csv. \`estimate_cost\` takes \`usage\`
(input, output, cache_read, cache_write token totals) to price measured usage.
Also as an Agent Skill: https://github.com/AndrewAvery7/promptspend/tree/main/skills

## Related

- [Calculator](${siteOrigin}/): cost a real workload across the whole catalog
- [Per-model pricing pages](${siteOrigin}/models/)
- [MCP server](https://github.com/AndrewAvery7/promptspend/tree/main/mcp)
- [Source](https://github.com/AndrewAvery7/promptspend)
`;
}
