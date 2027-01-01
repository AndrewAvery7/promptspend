# Architecture

PromptSpend is a scheduled data pipeline that publishes one JSON file, a static site that reads it, and
four other packages that read it too. The pipeline is the product; everything else is a consumer.

```
 ┌── daily, in CI ───────────────────────────────┐   ┌── in the browser ──────────────┐
 │ LiteLLM ─┐                                    │   │                               │
 │          ├─ allowlist ─ merge ─ validate ─ diff│─┬▶│ pricing.json ─ Catalog ─ engine│─▶ views
 │ OpenRouter┘     ▲                             │ │ │                     ▲         │
 │ overrides ──────┘                             │ │ │            tokenizer┘         │
 └───────────────────────────────────────────────┘ │ └───────────────────────────────┘
                                                   ├──▶ api/      promptspend.dev, keyless JSON and CSV
                                                   ├──▶ mcp/      @promptspend/mcp, for coding agents
                                                   └──▶ vscode/   the editor extension
```

**There is a server now, and this document said there was not for three releases after it landed.** The
sentence that used to open this file — _"no server, no database and no account system"_ — was true when
written and stopped being true when opt-in price alerts shipped. `worker/` is a Cloudflare Worker on D1
holding a push endpoint or an email address and the models being followed; `api/` is a second, stateless
Worker serving the catalog to anyone who asks; `updates/` is a third, serving the apps' signed updates
from R2 at `updates.promptspend.dev`, with its request logging switched off. Rule two of this project is that a claim must be true of
the code, and README.md was corrected at the time. This file and SECURITY.md were missed, which is the
ordinary way a document goes wrong: nobody re-reads the paragraph they are not editing.

Neither Worker is in the path of the estimator. Close the alerts form and the site is still a static page
that sends no pasted text anywhere (the scenario in its address does go to Google Analytics). Its remote requests are the footer's LaunchNest and Wellknown badge images,
which carry no data, Cloudflare's Web Analytics beacon, which reports page views to the site's
own `/cdn-cgi/rum`, Ahrefs Web Analytics (since 2026-11-28; no cookies; `src/lib/analytics/ahrefs.ts`), Microsoft Clarity (since 2026-11-29; session recordings and heatmaps, cookies, every text box masked; `src/lib/analytics/clarity.ts`), the Meta Pixel and LinkedIn Insight Tag (since 2026-11-29; page views only, for ad retargeting; `src/lib/analytics/ad-pixels.ts`), and (since 2026-10-24, apart from a pause on 2026-10-29; promptspend.com only) Google Analytics 4, which sets
cookies and, since 2026-10-29, runs with every feature on: the full address minus alert links' private
key, Google signals and ad personalization, the kind of page (`page_type`, a fixed label), and three key events with fixed labels or catalog model ids (`src/lib/analytics/events.ts`); never pasted text (`src/lib/analytics/`). There is still no account system.

## The data pipeline (`scripts/`)

`sync-pricing.ts` is the only stateful thing in the project and it runs on a cron.

| Stage     | Module                     | What it guarantees                                                                                                                                                       |
| --------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fetch     | `sync-pricing.ts`          | Bounded in time and size, shape-checked, retried. Losing a source, or getting a suspiciously small one, marks the run _degraded_ — and a degraded run publishes nothing. |
| Normalize | `lib/normalize.ts`         | Upstream keys become stable ids (`slugify`), per-token costs become per-million rates, and only families named in the allowlist are captured.                            |
| Merge     | `lib/merge.ts`             | The trust ladder: overrides beat the feed; the cross-check can only _flag_. Nothing published yesterday is deleted today.                                                |
| Validate  | `src/lib/pricing/types.ts` | The merged catalog satisfies the same schema the app enforces at load, down to enum values and cross-field sanity. Failure aborts the write.                             |
| Diff      | `lib/diff.ts`              | _Every_ field compared, split into price / metadata / review-state, plus a content hash. What the workflow commits is what the run produced.                             |
| Report    | `sync-pricing.ts`          | `public/data/sync-status.json` on every run, successful or not: source revisions, row counts, catalog hash, and why a degraded run stopped.                              |

Everything except the fetch is a pure function, which is why `scripts/lib/pipeline.test.ts` can exercise
the whole thing against fixtures with no network.

**Why family patterns.** `^gpt-5(\.\d+)?(-mini|-nano)?$` captures a model that does not exist yet. That is
the entire anti-staleness mechanism: new versions arrive on their own, flagged for review, instead of
waiting for someone to notice and edit a list.

**Why OpenRouter never wins.** It resells inference, so its prices legitimately differ from first-party
list prices. Treating it as a source would import that skew; treating it as a witness catches genuine
errors in the primary feed. On the first live run it flagged 11 of 70 models — every one a
reseller-versus-list difference, which is exactly the signal it is there to produce. Two of them (GPT-5.6
Terra and Luna) were later reconciled by hand against OpenAI's own pricing page, which confirmed the feed
and cleared the flag. That is the flag doing its job, not the feed being wrong.

**Why a flag is raised once.** A permanent disagreement must not open a pull request every morning, or the
genuinely new ones drown in it. `mergeCatalog` compares each reason against what the published catalog
already recorded and marks only the unrecorded ones `isNew`; the workflow gates on those.

**Why nothing is deleted.** A model missing from the feed is kept, marked `stale`, demoted from
`current` to `legacy`, and flagged — because
one truncated upstream response should not be able to empty the catalog, and because the resulting
deletion would have looked like a clean diff and been committed and deployed without anyone seeing it.
Retiring a model for good means adding its id to `retired` in the allowlist: a deliberate, reviewable edit.

**Why two dates.** `lastVerified` moves every run; `lastChanged` moves only when a number does. The UI
shows both because "prices are stable" and "the job stopped running" are indistinguishable from a single
date, and the second one is the failure worth catching.

**Why the vendors' own pages are re-read every morning.** For a feed-driven row, "every run" above meant
exactly that. For a hand-verified override it did not: `lastVerified` was pinned to whatever a person had
typed into `data/pricing-overrides.json`, so the only thing that moved it was another person. Rows
verified together aged together — twenty-seven read on 2026-08-03 became sixteen flags on 2026-09-05, in
one morning — while the 30-day rule that raised them was the only automation involved.
`scripts/verify-vendors.ts` now runs ahead of the sync: it groups every hand-verified row by its
`verifiedUrl`, reads each page once, has a model transcribe the listed prices into a fixed JSON shape, and
compares them with the record (`scripts/lib/vendor-check.ts`). The reader is DeepSeek when its key is
present — it is a transcription job, and the design tolerates a weaker reader (a mis-read is a flag or a
skipped date, never a wrong price) — with Anthropic as the fallback, whose structured output enforces the
shape that DeepSeek's JSON mode is only told about; the report names which one read. Agreement moves the date. Disagreement
raises `vendor-page-mismatch` carrying both figures. A page that cannot be read changes nothing, and the
30-day rule remains the backstop for one that stays unreadable. Three things are deliberate:

- **It never writes a price, and an AI reading alone never moves one.** The page is evidence; the override
  is the claim. A reading whose figure the page does not print is thrown away. A person resolves a
  mismatch, with one exception the owner approved on 2026-12-29: when the vendor's page and the feed agree
  within 1%, the sync corrects the record itself (`scripts/lib/auto-correct.ts`) and says so in
  `docs/pricing-changelog.md`. The new figures must be found on the page in plain code, the move must be
  half or less, no promotion may be involved, and every other rate on the row must still be printed.
- **The reading is blind.** The model is told which rows to find and nothing about what the record says,
  so it cannot confirm a figure by echoing it. A row may carry a `verifyHint` — one sentence naming where
  on the page to read, handed to the reader verbatim — and that is the one thing a person may say to it.
  It narrows _where_ to look and never says _what_ to find, so the reading stays blind. Alibaba's Model
  Studio page is why it exists: it renders a separate pricing table per region, each listing `qwen3.7-max`
  at a different rate, and a reader with no steer reported the China (Beijing) figure as a mismatch against
  a correct Singapore one, every morning, forever.
- **A provenance-only override is checked against the catalog's figure.** Such a row asserts that the
  feed's number was read off the vendor's page; that number is what the page has to still say.
- **A page that prints only a promotional rate confirms the rate in force.** OpenAI's page shows GPT-5.6
  Sol's promotional figures and never reprints the list price behind them. If the promotion agrees with the
  recorded `intro`, the date moves — that is the figure visitors are billed and the site shows — and the
  list price stays a claim the page cannot settle until the window closes, when the page prints it and the
  check catches any error the morning it starts to matter.

**Why each figure has its own date.** `lastVerified` is one date for a row, and it moves when the input,
output and cached-input rates are confirmed. A row can also hold cache writes, storage, long-prompt rates
and a promotion's own rates, and for those the row's date claimed more than anyone had checked.
`public/data/price-evidence.json` is the exact record: for every figure, the last day it was seen on the
vendor's page, the page, and the line it stands in. Plain code finds it (`scripts/lib/price-evidence.ts`);
where a page's layout defeats that, a rate the AI reading confirmed is dated without a line. The
figure has to be there as a price (`priceAt`): a dollar sign, the word USD, a price field or a table cell,
never matching digits such as the 1 in "per 1M tokens". A figure that was never found has no entry. `figureChecks` in `src/lib/pricing/evidence.ts` turns this into what a page
may truthfully say.

**`lastChanged` is optional, and absent is a real answer.** It is written only when `pricingChanged`
— the same comparison the changelog uses, exported from `scripts/lib/diff.ts` so the two cannot form a
second opinion — says that model's rates moved. A row published without it keeps none: there is
deliberately no `?? today` fallback in `mergeCatalog`, and none in `Catalog.pricesLastChanged()`, which
returns `null` rather than reaching for `generatedAt`. A model that has just appeared gets no date
either — nothing moved, something arrived, and `diff.added` is where that belongs.

**"Moved" is narrower than "differs".** `pricingChanged` distinguishes three events that all produce a
diff, because only one of them is a vendor repricing:

- **move** — both readings exist and differ. Stamped.
- **coverage** — one side is absent. We gained or lost a field we were not recording. Not a stamp, not a
  feed item, not `price_changed=true`; the changelog labels these **Coverage** rather than **Price**.
- **correction** — the number moved in the same run `provenance.source` or `verifiedUrl` did. We changed
  where we were reading, so the difference says nothing about the vendor. `mergeCatalog` reports these in
  `MergeResult.corrections` and leaves the date alone.

This cost the project once already, in the form the previous fix did not anticipate. Switching x.ai from
its model list to its pricing page backfilled a long-context tier and restated a cached-input rate from
0.5 to 0.3; both models were stamped, and `PRICES CHANGED 2026-08-06` appeared on the results panel with
no vendor having touched a rate. The earlier fix had already written down the diagnosis — "all 43 are a
field going from absent to a value, a rate gaining coverage, not a vendor changing one" — but encoded it
only in the repaired data, never in the comparison. Suppressing corrections can hide a genuine same-day
move; that trade is deliberate, and the next run catches it.

Both of those fallbacks existed, and together they put a fabricated `2026-08-02` on all 70 models — with
twelve claiming a change one day _after_ their own `lastVerified`, which says the number moved after the
last time anyone looked at it. Two invariants came out of it:

- **A generator fix does not repair what it already published.** `lastChanged` is carried forward
  untouched when rates hold, so correcting the stamping logic would have preserved every bad date
  indefinitely. The published catalog had to be repaired separately.
- **`validate:catalog` now fails the build when `lastChanged > lastVerified`**, naming the offending ids.
  The schema validator cannot catch this — both fields are individually valid dates, and only their
  relationship is impossible.

### Something watches the promise

Every gate above asks whether the code is correct. `.github/workflows/freshness.yml` asks the only
question a visitor has: is the published catalog actually current? It fetches
`promptspend.com/data/pricing.json` daily at 11:47 UTC — four and a half hours after the 07:17 UTC sync — and
alerts if `generatedAt` is more than two days old.

**Scheduled runs start hours late.** GitHub queues scheduled workflows and starts them late, worst at the
top of the hour. Through November 2026 the sync (then `0 11 * * *`) started 6 to 11 hours late and the
freshness check (then `0 15 * * *`) 4.5 to 11 hours late, so Healthchecks, with a four-hour grace, reported
both DOWN most days although every run succeeded. Both now run at an early, odd minute. Each Healthchecks
check must match its workflow's cron (UTC) and use a **14-hour grace**: the worst observed delay plus
margin. A longer grace means a stopped schedule is reported later; that is the trade for not crying wolf.

| Healthchecks check         | Workflow           | Schedule (UTC) | Grace    |
| -------------------------- | ------------------ | -------------- | -------- |
| `promptspend-sync-pricing` | `sync-pricing.yml` | `17 7 * * *`   | 14 hours |
| `promptspend-freshness`    | `freshness.yml`    | `47 11 * * *`  | 14 hours |

**The Worker starts the sync on time; GitHub's schedule is the backup.** Moving the minute did not cure
the lateness (the 07:17 sync still started at 17:41 on 2026-11-26), so since 2026-11-27 the alerts Worker
(`worker/src/sync-watch.ts`) has a Cloudflare timer at 07:17, 09:17, 13:17 and 19:17 UTC. Cloudflare fires on
the minute, and a `workflow_dispatch` starts within seconds. Each firing:

- starts `sync-pricing.yml` unless a run created today has succeeded or is still running (a failed run is
  retried by the next firing);
- from 09:17 on, reads the live `pricing.json` and opens one **Catalog age warning** issue when `generatedAt`
  is 20 hours old or more, commenting on it at later firings and closing it once the catalog is fresh.

**A merge that lands mid-sync restarts the sync.** If a pull request changes the same data files while a sync
is running, the sync cannot replay its commit. It then queues one fresh run and cancels itself
(`.github/scripts/push-with-retry.sh`), so it shows as cancelled, not failed. A restarted run that conflicts
again fails.

When GitHub's own late scheduled run arrives, its `gate` job stands down if a sync started at or after 07:00
UTC today has already succeeded. An earlier one, such as a manual run just after midnight, does not count: it
read the vendors' pages before the morning's changes.

**Every job has a time limit**, about three times its usual length (`scripts/lib/workflow-limits.test.ts` keeps
it so). GitHub's own limit is six hours, and a sync that hung held up every later one. Waiting for the live
site to show the new prices is a separate, read-only job, and the Healthchecks ping reports both.

The Worker needs the secret `GITHUB_DISPATCH_TOKEN` (a fine-grained token for this repository only, with
Actions and Issues read/write); without it every firing logs a warning and does nothing, and
`api.promptspend.dev/health` reports `syncWatch: false`. The 20-hour warning is separate from the two-day
freshness alert below and from the apps' warning on prices they downloaded over 24 hours ago.

The Healthchecks schedules and graces in the table were set by hand and have not been re-read since; with
the Worker starting the sync near 07:17, `promptspend-sync-pricing` should ping by about 07:30 UTC on a
normal day.

The two-day budget is measured on the build, and it is deliberately not 24 hours. The apps' 24-hour
warning is measured from when a device last downloaded the catalog, not from `generatedAt`, so a build that
is 27 hours old because a run started late breaks no promise. Late starts make gaps of more than 24 hours
between builds routine, and an alarm at 24 hours would fire on them.

**It reads the live site rather than the file in git, and that is the whole design.** Between a price
moving upstream and a visitor seeing it there are four places to fail: the sync errors or its sources go
degraded; the sync raises a review flag and the pull request sits unmerged; the deploy fails after a green
sync; or Pages serves a stale artifact. Checking the repository copy catches only the first. Fetching what
the site serves catches all four, because it asks the question from where the answer matters.

Two days rather than one because the sync runs daily, so one missed morning is a transient and two is a
fault. It opens a single issue with a triage order, reuses that issue instead of filing a duplicate every
morning, closes it on recovery, and fails the run so the alert also arrives as email.

This exists because on 2026-08-04 the sync failed at the pull-request step — Actions had read-only
permissions, so it pushed a branch and could not open the PR — and nothing surfaced it. The site quietly
served a day-old catalog until somebody happened to look at the Actions tab. A project whose premise is
"the numbers are never a year out of date" needs something that notices when they are.

## The cost engine (`src/lib/engine/`)

Pure TypeScript, no React, and the most heavily tested code in the repository. It is where a silent error
would be most expensive, so it gets the deepest investment.

- **`money.ts`** — rates are converted to integer micro-dollars and per-request costs computed in integer
  pico-dollars, so `0.1 + 0.2` problems cannot reach the screen and the parts of a breakdown always sum to
  its total. Past the exact range it finishes in `BigInt` rather than throwing: this code runs during
  render, and an exception there is a blank page. Scaling to month and year is ordinary floating point,
  which has ~15 significant digits against values needing at most 9.
- **`cost.ts`** — `sessionTokens` encodes the compounding-history formula; `conversationCost` prices the
  conversation **turn by turn**, applying caching, cache writes, batch discounts, reasoning multipliers,
  promotional windows and long-context tiers, and returns both the assumptions it made and any warnings
  about a scenario that could not run; `costAtScale` projects out to day, month, year, per-user and margin.
- **`csv.ts`** — quoting and formula neutralisation for the export. Display names come partly from an
  upstream feed, so a downloaded estimate must not be able to execute anything when it is opened.
- **`insights.ts`** — turns a comparison into the plain-language diagnosis shown beside the cards.
- **`observed-session-cost.ts`** — prices request-by-request totals for a conversation that already happened.
  Cache reads/writes, hidden reasoning when known, promotional windows and long-context tiers remain separate.
  It must not synthesize history: the observed request totals already contain the history each turn re-sent.

**Why per turn.** A long-context tier is a property of a single request. Pricing the conversation in
aggregate and applying one rate gets every turn wrong in one direction or the other, and — because the
aggregate is up to two hundred times larger than any single request — it was also what pushed the integer
arithmetic out of its exact range in the first place. Doing it properly fixed both.

Every assumption the engine makes travels with the result rather than being hidden inside it. The UI has
no way to display a number without also being able to display why it is that number.

## Tokenizing (`src/lib/tokenize/`)

A hybrid, because honesty is cheaper than false precision:

- **Exact** for OpenAI-family models, from `js-tiktoken`'s vocabulary files and our own merge loop
  (`bpe.ts`), whose time grows with the text rather than with the square of its longest unbroken run. A test
  holds its counts to the library's. The website counts in a worker (`background.ts`), so a paste cannot
  hold up the page, and each vocabulary is a file of its own, fetched only when someone pastes text for a
  model that needs it. The VS Code extension counts in its own thread (`index.ts`).
- **Estimated** everywhere else, from published characters-per-token ratios held in the catalog per model,
  with CJK counted separately because it tokenizes two to three times more densely.

The method is part of the return value, and the UI shows it. A tokenizer that cannot load, or a count that
runs past two seconds, degrades to the labeled estimate rather than breaking the page, and the next count
tries again.

## State (`src/state/`)

`useEstimator` owns the scenario and mirrors it into the query string, so any estimate is shareable by
copying the URL. Pasted prompt text is deliberately excluded from that mirror: prompts are often
proprietary and URLs leak into logs, referrer headers and chat history. Only the derived counts travel —
and for that to be true rather than aspirational, the hook writes the derived count back into the scenario
whenever a field is in paste mode, and records which fields those were in `pastedFields`. Without that
last step the link carried whatever the slider last said while the screen showed something else, and told
the reader it had restored their estimate.

Each pasted text is measured once, and models that share a tokenizer share its count. Exact counts are
cached because tokenising the same string twice is waste, but the cache is bounded and
keyed by a hash rather than by the text: keying by the text left a full copy of every keystroke's prompt
alive for the rest of the session.

Each model is costed against **its own** tokenizer's view of the pasted text, which is why two cards can
disagree about how many tokens the same prompt is. That is a real effect, not a rounding artifact.

## Rendering

Four views behind a single state hook. No router: the app is small enough that view state is a variable,
and the shareable state lives in the query string. Styling is plain CSS with custom properties on two
independent axes (`data-theme`, `data-accent`) plus a canvas variant — no utility framework, because the
design system is token-driven and a translation layer would only add a build step.

The Receipt is the deliberate exception to the single-entry shape. `receipt/index.html` is a second Vite
input so `/receipt/` is a real deep link on GitHub Pages, not a client-side route that depends on a 404
fallback Pages does not provide. It imports the same tokens and catalog loader, but has a stricter CSP because
it uses no inline geometry. `src/receipt/receiptSpec.ts` is the source for all three representations of the
object: the text shown on the page, the clipboard value, and the generated `instructions.txt`/`spec.json`
artifacts. `scripts/check-receipt.ts` fails the build if they disagree.

The Receipt never transmits the preceding conversation. The user copies a visible, temporary request into
their existing assistant, and that assistant reads current facts from the public API. If the assistant cannot
reach the API or cannot establish an exact model, the contract requires a limitation instead of a remembered
price. The site itself fetches the same-origin static catalog only to show whether the price source is ready.

## The other four packages

Four packages outside the site read the same catalog, and three of them import the same code. That is the
most important structural fact in this repository: none of them holds a rate table, a tokenizer or a copy
of the cost formula, so none of them can quietly disagree with the calculator.

| Package   | What it is                                                             | What it imports from `src/lib/`                       |
| --------- | ---------------------------------------------------------------------- | ----------------------------------------------------- |
| `api/`    | `promptspend.dev` — keyless JSON and CSV over the catalog, on a Worker | `pricing/` — the schema and its validator             |
| `mcp/`    | `@promptspend/mcp` — three tools for coding agents                     | `pricing/`, `engine/`, `select/`                      |
| `vscode/` | the editor extension — prices on the line that names the model         | `pricing/`, `engine/`, `select/`, `tokenize/`, `url/` |
| `worker/` | the alerts API — the one stateful service                              | nothing; it watches the published file                |

`mcp/` and `vscode/` reach the shared code through a `@/*` → `../src/*` mapping in their `tsconfig.json`
plus a matching alias in their esbuild step. **Both halves are load-bearing**, and it is worth knowing why
before touching either: `tsc` does not rewrite the paths it type-checks, so a build with the mapping and
without the alias compiles cleanly and then fails to resolve at runtime. `api/` skips the mechanism and
imports by relative path, which is equivalent and reads worse.

`mcp/src/tools.test.ts` asserts that `estimate_cost` returns what the site's engine returns for the same
scenario. That test is why the paragraph above is a guarantee rather than an intention.

**The no-bundled-prices rule is repeated in all four**, because the temptation is different in each and
the failure is identical. An extension sitting in the Marketplace for three months with rates baked into
it, or an npm package doing the same, is the purest possible version of the problem this project exists to
prevent. Each fetches the published catalog, holds it briefly, serves a labeled stale copy for a bounded
grace period, and then shows nothing rather than showing a number it cannot stand behind.

The one thing `vscode/` cannot borrow is the catalog's own ids. Roughly half of them carry the upstream
feed's routing prefix — `gemini-gemini-2.5-flash`, `xai-grok-4.5`, `zai-glm-5` — and nobody writes those
in source code. `vscode/src/vendor-ids.ts` strips the known prefixes, and a test fails the build when the
catalog grows a family nobody has classified. The alternative failure was silent: matching OpenAI and
Anthropic, missing every other provider, and looking exactly like working.

## Testing strategy

| Suite              | Guards                                                                                                                                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine/*.test.ts` | The maths, including compounding history, cache handling, promotional windows and negative margins.                                                                                                                                                                                                       |
| `tokenize.test.ts` | That the real tokenizer runs, that estimates stay within a sane margin of it, and that CJK costs more.                                                                                                                                                                                                    |
| `pipeline.test.ts` | The trust ladder, both sanity thresholds, cold-start behavior, stale retention, flag-once semantics, full-field diffing and changelog rendering.                                                                                                                                                          |
| `palette.test.ts`  | Colour-vision separation, simulated rather than assumed.                                                                                                                                                                                                                                                  |
| `catalog.test.ts`  | Schema validation, including the malformed cases the pipeline could produce.                                                                                                                                                                                                                              |
| `App.test.tsx`     | The views render, the URL round-trips, the tour and palette work, and every defect the pre-publication audit found stays fixed: caching off by default, paste-then-share fidelity, an extreme URL rendering rather than blanking, keyboard access to the chart, and no enabled control that does nothing. |
| `csv.test.ts`      | Quoting, escaping and formula neutralisation for the export.                                                                                                                                                                                                                                              |
| `contrast.test.ts` | Every accent on every theme and canvas, read from `tokens.css` itself.                                                                                                                                                                                                                                    |

Coverage thresholds are enforced in CI, and they are uneven on purpose: 90% on the engine and the pipeline
where a silent error is expensive, 70% overall. `npm run verify` is a single gate that both CI and the
deploy workflow call, so there is exactly one definition of "verified" and no way to publish past it.

The table above covers the site. Four more suites sit in `api/`, `mcp/`, `vscode/` and `worker/`, each
with its own runner and CI job; `docs/TESTING.md` has the breakdown and holds the total to what the
runners actually report rather than to what anyone remembers.

**What closed, and what did not.** This section used to name three gaps — no browser suite, no automated
axe pass, no visual-regression snapshots — and call Playwright plus axe the obvious next investment. Both
landed: 1232 browser tests at four viewports, and an axe pass at WCAG 2.1 A and AA that immediately found
two real defects, each a scrollable region no keyboard could reach.

Screenshot diffing is still absent, and now deliberately rather than pending. A visual suite has a real
running cost — every intended change becomes a diff to review and a baseline to re-approve, across four
viewports and two themes — worth paying once the design stops moving, and it has been moving weekly. See
`docs/DEFERRED.md`.

## Rendering non-goals

No router, no state library, no utility CSS framework. The app has one shared scenario object and four
views; each of those would be ceremony. Styling is plain CSS custom properties on `data-theme` /
`data-accent` / `data-canvas`, which a utility framework cannot express as cleanly.

## Deliberate non-goals

No accounts, no ads on the site, and the text a visitor pastes is never sent (`src/lib/analytics/private-box.ts` keeps Microsoft Clarity from sending a code computed from it; `SECURITY.md`). Those hold, and they
are the ones that matter. "No cookies" and "no analytics" used to sit here too and no longer do: since
2026-10-05 the website (only) counts visits in aggregate with Cloudflare Web Analytics, a cookieless beacon,
and since 2026-10-29 (owner decision 2026-10-06; first live 2026-10-24, paused that week until a new property existed) it also runs Google Analytics 4, which sets cookies. GA
loads for every visitor with no notice (since 2026-10-30) and no off switch or Global Privacy Control opt-out (since 2026-11-29); every region, the EEA, the UK and
Switzerland included, is treated the same, or only after _Accept_ if `ANALYTICS_REQUIRES_CONSENT` in
`src/lib/analytics/config.ts` is flipped; it receives the full address minus alert links' private key, with Google
signals and ad personalization on, the kind of page as a fixed `page_type` label (every page declares one in `<meta name="ps:page-type">`; `src/lib/analytics/page-type.ts`), plus three key events with fixed labels or catalog model ids (`src/lib/analytics/events.ts`). Since 2026-11-28 it also runs Ahrefs Web Analytics, which sets no cookies, and since 2026-11-29 Microsoft Clarity, which records sessions with every text box masked; and the Meta Pixel and LinkedIn Insight Tag for ad retargeting; none has an off switch. All six are disclosed in the privacy policy. From the store release that follows 0.1.2, the iOS and Android
apps also report screen names and a fixed list of actions to the same property through Firebase, since 0.2.1
with the advertising identifier (iPhone: only after the tracking prompt is allowed) and an in-app off switch (`apps/mobile/src/lib/usageStats.ts`); since 0.2.2 Microsoft Clarity and Meta's Facebook SDK follow that switch (`apps/mobile/src/lib/adTools.ts`), and from 0.2.7 Firebase Crashlytics does too (`apps/mobile/src/lib/crashReports.ts`). The VS Code
extension, the MCP server and the API's data have no analytics; the developer hub page at promptspend.dev/ loads the website's five tags from `api/src/tracking.ts` (2026-11-29).

Three entries that used to sit in this list have since been built, and recording that is more useful than
quietly deleting them: the opt-in alerts worker, the hosted API, and static pre-rendering — 159 crawlable
pages generated from the catalog after every deploy. Each was argued against here on the grounds that it
adds operational surface without making a single number more accurate. That is still the right test. Two
of them passed it for a reason the original entry did not anticipate: an API and a set of crawlable pages
put the same numbers in front of things that will never load a React app, and the alerts worker is the
only way a price change reaches somebody who is not already looking at the site.

What has not changed is that none of them sits in the estimator's path.

## What is deliberately not modelled

The estimator prices standard-tier, global-endpoint list usage. Regional and data-residency premiums,
fast/priority tiers, server-side tool call fees, fine-tuning and negotiated discounts are out of scope —
not because they do not matter, but because a rule-based price schema that expresses all of them is a
larger piece of work than the one this codebase currently is. The boundary is stated on screen under every
estimate and in the CSV export, so nobody has to guess where the model stops.
