# The generated pages

The calculator is one URL whose views are client state. That is the right shape
for a tool and the wrong shape for search: nobody types "LLM cost estimator" into
Google. They type **"gpt-5.6 pricing"** and **"claude opus vs gemini pro cost"**.

`scripts/build-pages.ts` gives every one of those questions a real page, built
from the same catalog and costed by the same engine as the app. 517 of them
today: 222 models, 24 providers, 268 comparisons, 3 indexes.

`/receipt/` is also a real crawlable page, but it is a product route rather than a catalog-generated page and
is therefore not included in the page arithmetic below. `/token-counter/` and
`/claude-token-cost-calculator/` are outside it too: their models and rates come from the same page set as the
model pages, and the calculator gives no total when the catalog lacks a rate it needs. Vite builds it from `receipt/index.html`; the
post-build step adds it to the sitemap and `llms.txt`.

Four more files are written by the same step and are not counted in the arithmetic either, because they are
not catalog pages: `/writing/` (a list of every article), `/data/` (what the open data files are, their
licenses and the archived DOI), `404.html` (what GitHub Pages serves for an address that does not exist;
`noindex`, with links to the main sections) and the favicon files. `sitemap.xml` is an index over one file
per kind of page (`sitemap-models.xml`, `-providers.xml`, `-compare.xml`, `-free-tiers.xml`, `-writing.xml`
and `-site.xml`), so Search Console reports each kind's coverage separately. `check:seo` also fails the build
if an indexable page has no link pointing to it from another page.

---

## Guide pages

`scripts/lib/guide-pages.ts` writes these, and returns their sitemap and `llms.txt` entries:

- `/cheapest/` and `/cheapest/<job>/`: current models ranked by what one job costs at the regular price. A model that wins only on an introductory price is named beside the answer with its last day, so the answer holds when the offer ends. The jobs are in `JOBS` in `src/lib/seo/cheapest-pages.ts`.
- `/price-index/`: the middle price of a flagship and a budget model at the end of each month, for a fixed set of labs. The method is in `src/lib/seo/price-index.ts`. The same numbers are in `/data/price-index.json` and `.csv`. A month that a later correction changed says so under the table.
- `/subscription-or-api/`: the coding sessions a month at which each main plan costs as much as the API. Plan prices, and any monthly API credit with what it covers, are in `data/plans.json`. Read each vendor's page again when the build warns that a reading is over 45 days old, then change `readOn`.
- `/check-a-bill/`: prices the usage file a vendor exports, or a typed table, and says what cheaper models would have charged. The boxes, the reading and the sums (`src/lib/usage/`) are in a sandboxed frame that the page's own scripts, and so the measuring tags, cannot open (`src/chrome/bill-check.ts`); `tests/browsers/real-tags.spec.ts` holds that with the real tags running. `src/lib/usage/parse.ts` lists the file formats it knows.
- `/speech-to-text/`, `/text-to-speech/`, `/reranking/`: what each vendor charges and what the reader's own month comes to, from `data/speech-and-reranking.json`. The sums are in `src/lib/unit-prices.ts`, shared by the page and its script (`src/chrome/unit-price-calculator.ts`). A vendor with no usable unit price goes under `noUnitPrice` with the reason, never as an estimate.
- `/embed/`: a calculator and price tables other sites can show. The calculator is a frame served by the pricing API at `promptspend.dev/embed/calculator/` (`src/lib/embed/calculator.ts`), the only address of ours that may be framed. Each table is one SVG file (`/embed/<name>.svg`) with no script and no cookies. The tables are chosen by rule in `src/lib/seo/embed-page.ts`.

A page comparing price sites was written in December 2026 and withdrawn before publication at the owner's decision. `check:seo` fails if anything at that address is built or listed.

Three lists are read by hand, and the build warns when a reading is over 45 days old. After 90 days they are hidden:

- `data/hosts.json`: what the same model costs at Amazon Bedrock, Google Cloud, Azure, Groq and Together AI, on the model pages ("Where to buy it"). A model's table also hides when our own price for it has moved since.
- `data/embeddings.json`: embedding prices, on `/cheapest/document-search/`.
- `data/speech-and-reranking.json`: speech and re-ranking prices, on their three pages. Every row carries two readings made separately, `rate` and `secondReading`, and the build fails if they differ. An announced change goes in `later` and takes over on its day; a shutdown goes in `ends`.

Quality and speed beside the price is written but **not published**: `PUBLISH_QUALITY` in `src/lib/seo/quality.ts`. It needs Artificial Analysis's written permission first, and `data/quality.sample.json` holds invented figures only.

Articles can ask for figures too: see the comment at the top of `src/lib/seo/article-prices.ts`.

## What gets built

| URL                    | Count | Contains                                                            |
| ---------------------- | ----- | ------------------------------------------------------------------- |
| `/models/`             | 1     | Every model by blended rate, with one workload costed on each       |
| `/models/<slug>/`      | 222   | Full rate card, three monthly bills, rank, alternatives, provenance |
| `/providers/`          | 1     | Every provider, model counts, cheapest model                        |
| `/providers/<slug>/`   | 24    | That provider's models, cheapest first                              |
| `/compare/`            | 1     | Every head-to-head                                                  |
| `/compare/<a>-vs-<b>/` | 268   | Two models side by side on the same three workloads                 |

Beside these, and outside the counts above because they are built from
`data/free-tiers.json` rather than from the catalog, the build writes the
free-tier pages: `/free-tiers/`, comparing every provider, and one
`/providers/<slug>/free/` per provider, quoting what each vendor's own pages say
about free use, with a link and a read date on every fact. They have their own
rules and a daily check of every quote; see [FREE_TIERS.md](FREE_TIERS.md).

Aliases and rows upstream has stopped listing do not get model pages. Two URLs
for one purchasable model would compete with each other.

One kind of alias gets a **family page** instead: a vendor's plain name for a
family (`gpt-5.6`, which is billed as GPT-5.6 Sol). `/models/gpt-5-6/` says what
the plain name is billed as and lists every general-purpose member with its
price and a link. It is built only where the catalog holds the alias and at
least three members have pages (`src/lib/seo/family-pages.ts`), so a pair or a
single model never gets one. A member that is retired stays in the table, marked,
so the address is permanent. There is one today, outside the counts above.

A comparison URL that was published once but can no longer be built — one of
its two models has lost its page — is written as a short signpost instead of
being left to 404: it says the comparison is retired, links to whichever model
survives and to `/compare/`, carries `<meta name="robots" content="noindex">`
and a canonical to the surviving model's page (or `/compare/`), and is kept out
of the sitemap and out of the counts above. There are none today.

## The answer comes first

A model page opens with a card: the input and output price, one real monthly
bill, the way into the calculator, and where and when the price was read. A
comparison opens with a verdict (who is cheaper, by how much, and whether the
winner is still sold), then the two models side by side. Both are built in
`src/lib/seo/price-cards.ts`; everything else on the page follows them.

- The tick beside "Checked on ... own page" appears only when the price was read
  on the vendor's own page. The date is the older of the two days
  `price-evidence.json` last found the input and the output price there. A price
  from a feed says so, with no tick.
- The bill in the card is the first example the model can run. A model whose
  context window is too small for all three gets no bill.
- No bill is called "list price": while a promotion runs it is not one. A bill
  is "before caching or batch discounts", or at the intro price with its last day
  and the bill after it.
- The bill with caching is the calculator's own sum (`priceModel`) with "Reuse the
  conversation so far?" answered yes: up to 71% of the chatbot's input is read from
  the cache, and 85% of the coding agent's. New text on each turn is billed at the
  write price in place of the input price, and the page says so (`cachingBasis`). `caching-bill.test.ts` holds the page to the
  calculator's figure.
- Each worked example also shows the bill with prompt caching and through the
  batch queue, or says why not. "With caching" means every turn after the first
  rereads the whole earlier conversation from cache (`ownCacheCeiling`), the most
  a conversation can reuse. A vendor with no cached or batch price on file is
  said to have none on file, never none.
- A retired model is never recommended. The verdict names it and points to the
  other one.

### Tables on a phone

Under 640px a price list is laid out as rows by `css.ts`: name and deciding
figure on one line, the rest beneath. It is the same `<table>`, marked
`class="rows"`, with a class on each cell for its place (`r-name`, `r-main`,
`r-sub`, `r-in`, `r-out`, `r-note`). Laying a table out as a grid makes browsers
stop announcing it as a table, so `withTableRoles()` adds the roles back to every
`rows`, `rates` and `bills` table. A script that rebuilds rows (the two media
estimators) must write the same classes and roles.

Days in those lists are short ("Jan 6"), never break across lines, and carry a
year only when they are more than half a year from the build (`listDay`). The
caption says what the monthly figure is for and what the rows are sorted by,
because a phone hides the column headings.

A list of more than 30 rows shows the first 25 with a "Show all" control. That
control and the comparison's "With caching" switch are form controls read by
`:has()`: no script, every row and both tables in the HTML, and a browser without
`:has()` shows everything.

## How prices and dates are written

`src/lib/seo/figures.ts` writes both, for every page. A price has at least two
decimals in a table (`$4.00`, `$0.20`), and keeps a whole number whole in a
sentence (`$4`); it never has one decimal. A day is written `Dec 28, 2026`,
wherever the words came from: `layout` rewrites ISO days in the text of the
page, and leaves attributes, code and quoted text alone.
`src/lib/seo/written-style.test.ts` reads the published pages and fails on
either.

## The rule these pages live or die by

**Every page must contain something no other page contains.** Mass-produced
pages that differ only in a name are doorway pages, they are recognized as such,
and they drag down the pages around them.

So each carries its own rate card, its own three monthly bills, its own position
in the catalog, its own cheaper alternatives, and its own honest warnings — a
promotional window, a review flag, a workload that will not fit the context
window. `npm run check:seo` fails the build if two pages share a title or a
description.

### Why the comparison set is curated

The combinatorial answer is 222 × 221 ÷ 2 = 24,531 pages, nearly all comparing
things nobody would choose between. A $0.14 flash model against a $75 frontier
model is not a decision, it is a category difference.

A pair qualifies only when it is a real decision: both models current and still
listed, from **different providers** (which is what people search — "claude vs
gpt", never "gpt-5 vs gpt-5-mini"), both scored, and within 3× of each other on
blended rate. Each model contributes its three nearest peers by capability; the
union is deduplicated and capped. **Reaching the cap is logged**, because a page
set that quietly shrank looks exactly like one that is complete.

### A comparison, once published, stays published

The rule above is re-run on every build, and a model arriving shifts everyone's
nearest peers. Until October 2026 that meant a pair could qualify one morning
and not the next, and its URL fell through to GitHub Pages' bare 404 along with
whatever it had earned in search: 92 pairs had been built at one time or
another, and only 75 were still live.

Now every pair ever published is recorded in `data/published-pages.json` (the
page ledger, below), and the build keeps generating it for as long as both of
its models have pages — even when the rule would no longer pick it, and even
when one side has since been retired by its vendor (the page then says so). The
cap applies only to pairs being published for the first time. The 17 pairs
that had dropped out were recovered by replaying every catalog since
2026-08-02 through the page builder, and checked against the live sitemap and
the Wayback Machine.

The copy is deliberately data-driven rather than templated: besides the three
monthly bills and the rate cards, each comparison lists what separates the two
apart from price — context window, output ceiling, reasoning, vision, caching,
batch discount — and only the differences that actually exist for that pair.

### Which comparisons get the full analysis

Thirty of them, picked by a rule on every build (`src/lib/seo/featured-pairs.ts`). A pair in
`data/featured-comparisons.json` keeps its place while both models are current. The remaining places go to
the strongest pairs of current, scored models from different vendors, recent or high scoring, at most five
pairs to a model. A pair leaves the morning either model is retired. The rule never publishes a page and
never picks one held out of the sitemap. Every other comparison of two current models still gets the verdict
per workload.

### Live prices in an article

An article can ask for a table on a line of its own, filled from the catalog on every build and dated with
the day those prices were checked:

- `[[cheapest: 10]]`: the lowest blended list prices among current general models.
- `[[cheapest-by-lab: amazon, openai]]`: each lab's cheapest current model.
- `[[prices: gpt-6-luna, claude-haiku-5-5]]`: these models, in this order.
- `[[promotions]]`: every introductory price in force that day, with its last day.

A misspelled id fails the build. The words around a table stay hand-written, so date any claim that can
change. The build prints a warning when an article names a retired model without saying so, or describes an
offer whose last day has passed. Monthly price reports are exempt: they describe a month that is over.

## The page ledger and `lastmod`

`data/published-pages.json` records, for every generated page: the date it was
first published, a fingerprint of its **material** content, and the date that
fingerprint last moved. That last date is what `sitemap.xml` reports as
`lastmod`.

It used to report the build date on every URL, every day, which told Google
that 170 pages changed each morning when on most mornings none had. Google uses
`lastmod` only when it is "consistently and verifiably accurate", so a value that
is always today is a value it learns to ignore.

What counts as material, per page:

| Page                | Changes when                                                                       |
| ------------------- | ---------------------------------------------------------------------------------- |
| a model             | its rates (as in force that day, so a lapsing promotion counts), limits, status, … |
| a comparison        | either of its two models changes                                                   |
| a provider          | any of its models changes, arrives or leaves                                       |
| an index            | any page it lists changes, arrives or leaves                                       |
| the calculator      | the model table changes — it shows the same prices                                 |
| PromptSpend It      | the words on `/receipt/` change (its components' text, its title, the copied text) |
| the app page        | the words on `/app/` change (its text, title and description)                      |
| an information page | its Markdown changes; the `updated` line is the review date it prints, not this    |

Deliberately **not** material: `lastVerified`, which the sync moves every
morning whether or not anything changed, the footer's catalog date, and anything
on a model page that depends on other models (rank, cheaper alternatives) — one
model arriving must not re-date eighty pages.

The ledger is written by `npx tsx scripts/check-pages.ts --fix`, which the daily
sync already runs before it commits; the date it records is the catalog's own
`generatedAt`, so the same catalog always produces the same file and building
twice on different days with the same catalog gives the same sitemap. Without
`--fix` the script **fails** if the ledger has not recorded a page the build
produces — otherwise that page would quietly be dated "today" on every build
until somebody noticed. Entries are never removed. If you change the catalog,
the page code or the words of an information page, `/receipt/` or `/app/` by hand, run `--fix` and commit the file with your change.

## Three constraints, each the reason for the next

1. **Complete without JavaScript.** These pages state numbers, and every one of
   them is in the HTML, so a crawler or a reader with scripts off gets the whole
   page. Since 2026-10-06 (owner decision) a page may add PromptSpend's own
   scripts on top, from this site only (`script-src 'self'`, via `layout`'s
   `scripts` option), to make a chart interactive or a table filterable.
   Enhancement, never content: the no-JavaScript browser tests stay. The only
   inline `<script>` is the JSON-LD data block, which is not executed. Every page
   now carries two such scripts: the calculator's live header (search, accent and
   canvas picker, dark mode; `src/chrome/site-header.tsx`) and a tiny blocking one
   that applies the saved theme before first paint. Both are files on this site,
   and the header is also in the HTML, drawn at build time from the same
   component, so it is there without them.
2. **Therefore a very tight policy** — `default-src 'none'`, with the JSON-LD
   admitted by its exact SHA-256 rather than `'unsafe-inline'`. The hash is
   computed over the string that is actually emitted, so the two cannot drift.
3. **Therefore almost no external anything**: no fonts from anywhere but this site
   (`font-src 'self'`, for the header's typefaces), no images beyond an
   inline SVG favicon and the footer badges. Two images load from another
   server, both with no referrer: the LaunchNest badge (launchnest.io; its
   verifier refuses a local copy, approved 2026-10-05) and the Wellknown live
   MCP status badge (wellknown.network; a copy would freeze it, approved
   2026-11-02). A third live badge, mcptry's, is relayed by this project's own
   developer hub (promptspend.dev/status/mcptry.svg), so `img-src` admits that
   origin and visitors never contact mcptry.
   The same day he approved Cloudflare Web Analytics: Cloudflare injects its
   beacon as it serves each page, so `script-src` also admits
   `https://static.cloudflareinsights.com`, and the beacon reports only to
   this site's own `/cdn-cgi/rum`. Since 2026-10-29 (owner decision
   2026-10-06) the site header's script also starts Google Analytics 4 on
   promptspend.com, so `script-src` admits `https://www.googletagmanager.com`
   and `connect-src` and `img-src` admit Google Analytics' collection hosts,
   named in `src/lib/analytics/config.ts`. Since 2026-11-28 it also admits
   Ahrefs Web Analytics (`https://analytics.ahrefs.com`) and since 2026-11-29
   Microsoft Clarity (`https://*.clarity.ms` and `https://c.bing.com` in
   `script-src`, `connect-src` and `img-src`), and the Meta Pixel and LinkedIn
   Insight Tag (`https://connect.facebook.net` and `https://snap.licdn.com` in
   `script-src`, `https://www.facebook.com`, `https://px.ads.linkedin.com` and `https://px4.ads.linkedin.com` in
   `connect-src` and `img-src`). The privacy page's on/off
   control was removed on 2026-11-29 (owner decision: no off switch).

A consequence worth knowing: `style-src 'self'` with no `'unsafe-inline'` means
**an inline `style=` attribute is silently dropped**. There is a test asserting
none exist.

## Slugs are permanent

A slug is derived from the model **id**, never the display name. Display names
get tidied up — the changelog is full of it — and a URL that moves throws away
everything the page has earned.

The one transformation is collapsing a doubled leading token, so
`gemini-gemini-2.5-flash` becomes `gemini-2-5-flash` rather than something that looks
like a bug to anyone reading the URL. `assertUniqueSlugs` fails the build if two
ids ever land on one address; a collision would mean the second page silently
overwrote the first.

## Where it runs

```
npm run build          # build:chrome, vite build, then build:pages
npm run build:pages    # just the pages, against an existing dist/
npm run check:seo      # the gate
```

A post-build script rather than a Vite plugin: it needs the finished `dist/`, it
writes ~160 files, and keeping it out of the config leaves `vite.config.ts` about
building the app. `sitemap.xml` moved here too — it has to list these pages, and
the config has no idea they exist.

`check:seo` asserts, on the built artifact: unique titles and descriptions within
length limits, a self-referencing absolute canonical on every page, valid
JSON-LD, a policy with no `unsafe-inline`, a sitemap entry per page, and that
**every internal link resolves to a file that exists**. That last one catches the
failure with no symptom: the page renders perfectly and the link is dead.

---

## IndexNow

When prices move, `scripts/ping-indexnow.ts` submits exactly the pages whose
`lastmod` moved in that commit, read by diffing the page ledger against the
previous commit's — the same dates the sitemap reports, so the two cannot
disagree. A morning that re-verified every price without moving one submits
nothing. It runs from the same workflow that notifies subscribers, on the same
trigger. (On the first deploy after the ledger was introduced there is no
previous ledger to diff, so it falls back to working the set out from the price
changes.)

Articles are not in the ledger, and an image or video price can change on a day no
text price does, so those three have their own step: every deploy compares the live
`sitemap-writing.xml`, `sitemap-images.xml` and `sitemap-video.xml` from before and
after, and submits each page that is new or has a new `lastmod`, plus `/writing/`
when an article changed
(`scripts/ping-indexnow-articles.ts`, job `announce-articles` in `deploy.yml`).

**Bing, Yandex, Seznam and Naver read this. Google does not** — it has never
joined IndexNow and finds these pages through the sitemap and ordinary crawling.
Worth stating plainly, because "we tell search engines when prices change" sounds
like it includes the one that matters most.

Submitting the whole sitemap on every change would be simpler and is exactly what
gets a host's submissions ignored: the protocol is for pages that genuinely
changed, and crying wolf on 160 URLs a day teaches a crawler to stop listening.

The key is `scripts/lib/indexnow.ts` and it is **public by design** — the whole
verification model is that it is readable at
`https://promptspend.com/<key>.txt`. The build emits that file; `check:seo`
fails if it is missing, because without it every submission is refused and the
only sign is a 403 in a job nobody reads.

The developer hub (`promptspend.dev`) serves the same key at its own root
(`api/src/indexnow.ts`), and its deploy job submits its one indexable page,
`https://promptspend.dev/`, after each successful deploy. Ahrefs' audit of the
hub lists "changed pages not submitted to IndexNow" until that is in place.

A rejected submission is a warning, never a failed build. IndexNow is an
optimization on top of ordinary crawling, and it must not be able to turn a
perfectly good pricing update into a red deploy.

---

## Search Console will report structured data "issues" that must not be fixed

Google emails two recurring warnings about the model pages. Both are expected,
and four of the five suggested fixes would require publishing something untrue.
Read this before acting on one.

**Product snippets — missing `aggregateRating`, missing `review`.** These pages
carry `name` and `offers`, which is valid: Google requires only `name` plus one
of `review`, `aggregateRating` or `offers`. The warning is documented behavior
for supplying `offers` alone — its own reference says the test "may report a
warning if you provide `offers` without `review` or `aggregateRating`".

There are no reviews and no ratings, because nobody reviews or rates a price
list. Inventing them is not a shortcut, it is the one thing Google names a
manual-action offense: _"reviews or ratings not by actual users may result in
manual action"_, alongside _"don't mark up irrelevant or misleading content,
such as fake reviews"_. **These two warnings are permanent. Leave them.**

**Merchant listings — missing `image`, `shippingDetails`,
`hasMerchantReturnPolicy`.** Merchant listings are for pages "where customers
can purchase products from you". Nothing is sold here; the rates belong to the
vendors and every page links to the vendor's own page to prove it. There is no
shipping and there is no returns policy, so both fields would be fabrications,
and the `image` — an API endpoint has no photograph — would mean attaching a
picture of something else to satisfy a validator. The `image` issue is flagged
**critical**, which means only that it blocks a merchant-listing rich result
these pages should never earn.

What _was_ wrong: the offers carried `availability: https://schema.org/InStock`,
asserting stock held for sale. That has been removed. It was false on its own
terms, and it was the strongest signal inviting Google to grade a price
reference as a shop.

> Whether removing it stops the merchant-listing mail is unverified — Google
> decides what to evaluate, and the warning may persist. The reason to remove it
> was that it was untrue, not that it was noisy.
