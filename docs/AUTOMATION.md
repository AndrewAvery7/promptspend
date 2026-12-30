# Automation for working on this project

What runs by itself, what can be asked for by name, and what to do when one of
them gets in the way. Everything here exists because the same manual step or the
same mistake kept costing a gate run; none of it changes what the site does.

The Claude Code parts live in `.claude/` and are committed, so every checkout
and every worktree has them. Personal state (`settings.local.json`,
`launch.json`, `worktrees/`) is ignored.

## Hooks: automatic, while Claude works

| Hook                                        | When                     | What it does                                                                                                                                 |
| ------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `.claude/hooks/format-edited-file.mjs`      | After any Edit or Write  | Runs Prettier on that one file. `npm run verify` fails on a file Prettier would rewrite, so the gate can no longer fail on formatting.       |
| `.claude/hooks/protect-generated-files.mjs` | Before any Edit or Write | Refuses a hand edit to a file a script owns, and says what to do instead. Bash is not covered: the scripts that write these files run there. |

The protected files: `data/published-pages.json` (the page ledger: hand-pruning
it once made dozens of comparison URLs 404), `public/data/pricing.json`,
`public/data/sync-status.json`, `public/data/vendor-check.json`,
`public/data/price-evidence.json`,
`public/data/free-tier-check.json` and `docs/pricing-changelog.md`.

The formatter never blocks: a file Prettier cannot parse is reported, not
refused. To make a deliberate hand edit to a protected file, set
`PROMPTSPEND_ALLOW_GENERATED_EDIT=1` for the session. To turn a hook off, delete
its entry from `.claude/settings.json`.

## `/ship`: the release chain in one command

`.claude/skills/ship/SKILL.md`. Runs the local gate, opens the pull request,
**proves a full `CI` run exists for the head commit** (a pull request here can
look green when only CodeQL ran), squash-merges once it is green, waits for the
deploy, and checks the live site for the specific thing the change did. It also
covers the Workers and the tracker. Say "ship it" or type `/ship`.

## Reviewers: ask for them by name

Both are read-only. They report; they never edit.

- **`source-fact-checker`**: re-reads every sourced fact or price in a data file
  (`data/free-tiers.json`, `data/pricing-overrides.json`) against its live
  source and tries to prove it wrong. The free-tier pages shipped after one of
  these found 17 real errors in 99 facts. Run it before any data-heavy release.
- **`privacy-claims-auditor`**: compares every public privacy promise with what
  the code, the configuration and the stores' declarations actually do. Run it
  before any release that changes tracking, cookies, accounts, sponsors,
  logging or storage. Its first run found eleven claims that were no longer
  true.

## `npm run check:test-badge -- --fix`

The README badge and `docs/TESTING.md` publish exact test counts, and the same
five figures went stale every time a test was added. `--fix` rewrites the
figures that are only numbers: the badge, its alt text, the totals, each
suite's count and each per-file row's count. It cannot invent what a new test
file guards, so a missing table row is still reported for a person to write.

## Deploying the Workers on merge

`.github/workflows/deploy-services.yml`. The Pages deploy publishes the website
and touches no Worker, so a merge that changed `api/`, `worker/` or `updates/`
left the live service on the old version until somebody deployed by hand.

It deploys only the Worker whose code changed, after the same `npm run verify`
the package's CI job runs, and confirms the live service answers. It does
**not** run database migrations. Before every alerts deploy it asks the live
database which migrations it has (`.github/scripts/pending-migrations.mjs`, one
read) and stops if one is missing or the question cannot be answered; run
`npm run release` in `worker/` yourself then. If something breaks, see
[RECOVERY.md](RECOVERY.md).

### One-time setup (needs the account owner)

Without these two secrets the workflow still runs, prints a warning naming the
manual command, and succeeds, so a missing secret never turns a merge red.

1. In the Cloudflare dashboard open **My Profile → API Tokens → Create Token →
   Create Custom Token** and give it only what the workflow uses:

   | Scope   | Permission                 | Why                                             |
   | ------- | -------------------------- | ----------------------------------------------- |
   | Account | Workers Scripts: **Edit**  | Deploy the three Workers                        |
   | Account | D1: **Read**               | Ask the alerts database which migrations it has |
   | Account | Account Settings: **Read** | `wrangler` looks the account up                 |
   | Zone    | Workers Routes: **Edit**   | Keep the Workers on their addresses             |

   Limit the account rows to the one account that holds the Workers and the zone
   row to `promptspend.dev`. The **Edit Cloudflare Workers** template also works,
   but adds storage and every zone. The one thing to leave out on purpose is
   **R2**: with it, a stolen key could replace the app updates (which are signed,
   so phones would refuse them) or delete them.

2. On the Workers overview page copy the **Account ID**.
3. In GitHub open the repository's **Settings → Secrets and variables →
   Actions** and add two repository secrets: `CLOUDFLARE_API_TOKEN` (the token)
   and `CLOUDFLARE_ACCOUNT_ID` (the ID).
4. Open **Actions → Deploy the API, alerts and app-update Workers → Run
   workflow** once to confirm it deploys them and the final steps pass.

Never paste the token into a chat or a file in the repository.

## How other people's code is kept away from the keys

`scripts/lib/workflow-safety.test.ts` holds every workflow to these rules:

- A key goes to the one step that needs it, never to a whole job, so an install,
  a build or a test cannot read it.
- Every action is pinned to a commit, every install skips install scripts, and
  every tool comes from a lockfile.
- An input or a step's result reaches a script as an environment variable, never
  pasted into it.
- A new release waits seven days before Dependabot or the weekly mobile jobs
  take it. Dependabot's security updates do not wait. For an urgent mobile fix,
  read the release, then run **Mobile dependency triage** or **Expo drift check**
  by hand with a smaller `min_age_days`.
- The two weekly mobile jobs install and test with read-only access and hand a
  patch of named files to a second job that installs nothing.

**Publishing `@promptspend/mcp`** (`.github/workflows/publish-npm.yml`, started
by hand) uses npm's trusted publishing: npm accepts the package because GitHub
vouches for this workflow, so there is no npm key to steal, and npm shows which
commit it was built from. It needs one setting on npmjs.com first; the
workflow's header names it.

## The weekly watch on deferred additions

`data/later-additions.json` lists models and labs that have a vendor price page but are not in the catalog yet. Since 2026-12-03 a model whose vendor page the daily vendor-page check can read is added straight from that page (a full `pricing` override with `vendorVerified`, `verifiedUrl` and an id the feed would give it), so this list is for the rest: pages the check cannot read. A launch price with no published end date goes in the override's `openPromo`, so the check confirms the page instead of flagging the promotion daily. `.github/workflows/watch-later-additions.yml` reads the feed every Monday and opens one issue, "Later additions now in the price feed", the week any of them appears. It adds nothing itself, and the issue closes itself once everything on it has been added. To put something on the list, add an item with a feed-key pattern anchored on the vendor's own prefix, so a copy hosted by a cloud never counts.

## The daily shut-down check

A vendor's pricing table can keep printing a rate long after the model behind it is gone, so the daily vendor-page check, which confirms prices, cannot see a shutdown. On 2026-10-29 o1, o1-pro, o3-mini and o4-mini had been shut down for six days, and Gemini 3.1 Flash Lite Preview for five months, while PromptSpend still showed all of them as current. `scripts/check-shutdowns.ts` runs every morning before the sync. It reads the deprecation pages of OpenAI, Anthropic, Google, Cohere and Mistral, which are plain tables, so no model or key is involved, and writes `public/data/shutdown-check.json`. The sync then raises a `vendor-shutdown` review flag on any live model whose shutdown date has passed, and the usual rolling issue says so. Only exact dates count ("Not sooner than…" never does). OpenAI's dated snapshots are not matched to their undated alias, because `gpt-4o-2024-05-13` can be shut down while `gpt-4o` lives on. The check never archives anything: the fix stays a deliberate `status: "deprecated"` override with a `$note` quoting the page, and once that is made the flag stops. Scheduled shutdowns are listed in the report too, so they can be seen coming. Google's page must be requested with `accept-language: en`; without it Google serves a randomly chosen machine translation whose headers the reader cannot find. Mistral's page renders its header and its rows as two separate tables, writes US dates with deprecation and retirement in one cell, and uses dated API ids the catalogue does not, so it is matched on the display name ("Mistral Medium 3"), with the version required whenever the page repeats a name ("Codestral" 25.01 and 24.05). Every page is read for both kinds of table, markdown and HTML, whichever it was asked for: Google switched its `.md` copy to plain HTML tables around 2026-12-17 and the check read nothing from it for twelve days. A page that gives fewer dated rows than its `minNotices` counts as unread, and an unread page keeps the dates it last gave, marked `lastReadOn`. Not covered, as of 2026-10-29: xAI (its retirement notices are one-off migration pages without a date per model), Alibaba (a policy page, no per-model dates), Amazon Bedrock (its lifecycle table is drawn in the browser), and DeepSeek, Moonshot, Z.ai, MiniMax, Xiaomi, Inception, Meta and Microsoft (no deprecation table published). Their models still rely on the vendor-page price check and the stale-row rule.

## The night a promotion ends

A promotion ends at midnight UTC. The calculator switches by itself, but the generated pages are priced on the catalog's own date, so until the 07:17 sync they printed a price nobody could still get, and so did any rebuild in between. `.github/workflows/turn-site-date.yml` runs at 00:05 UTC, with a second try at 01:35. When a promotion has ended since the pages were priced, it writes that day to `data/site-date.json`, records the changed pages, commits and deploys. Pages use whichever is later, the catalog's date or that day (`scripts/lib/site-date.ts`). It fetches no price, leaves the catalog alone and tells no subscriber: the daily alert check announces the ended promotion, once. GitHub can start it late, so the gap shrinks but may not close. To see what a night would do: `npx tsx scripts/turn-site-date.ts --dry-run --now 2027-01-01T00:05:00Z`.

## A price only the feed reports

The LiteLLM feed is a public file that anybody can propose a change to. Until 2026-12-29 a jump of more than half was published at once with a flag, and the flag compared today with yesterday, so by the second morning it had cleared itself with the wrong price still up. Now `scripts/lib/merge.ts` holds such a change: the row keeps its last confirmed price and date, and `provenance.pendingChange` carries the reported rates and the day they were first seen. It is released by the vendor's own page (the daily vendor check looks for flagged rows too), by OpenRouter within 1%, or by a person writing the new rates as `confirmedPrice` on the row in `data/pricing-overrides.json`. A row marked `vendorVerified` whose price comes from the feed is held for a move of any size, and only the vendor's page releases it. Flags for a new model and for an unsettled jump also stay until a second source or a person answers them.

New rows are checked alone before they join the catalog (`scripts/lib/feed-guard.ts`): a model id may hold only letters, digits and `. _ : / @ -`, and a display name at most 80 plain characters. A row that breaks a rule is left out and listed for review; it no longer stops every other price from publishing.

## Which AI reads the vendor pages, and what it costs

DeepSeek reads them, with Claude as the backup. Until 2026-12-29 the backup took over only when DeepSeek refused its key; now a page one reader fails on goes to the next at once, and a reader that fails twice running is set aside for the morning (`scripts/lib/reader-chain.ts`). `readers` in `public/data/vendor-check.json` is the cost log: calls, failures, tokens in, tokens served from cache, tokens written to it, tokens out and dollars at this catalog's own rates. The instructions are identical for every page and cached on both services. On 2026-12-29 a full reading took 53 calls and 2 to 4 cents, with three quarters or more of the input tokens from cache.

The backup is needed only on a bad day, so it can stop working unnoticed. **Try a vendor-page reader** (`.github/workflows/check-readers.yml`, started by hand) runs the check with one reader and writes nothing. Use it before changing either model: `model` takes any model id, `only` limits it to some pages.

## The alarm on the checks themselves

A check that can no longer read its source finds nothing wrong, so it looks healthy. `.github/workflows/watch-checks.yml` runs `scripts/watch-checks.ts` as each sync finishes, and once more on its own schedule. It reads the reports the morning's checks leave behind (vendor pages for text, images and video, shut-down dates, free-tier wording, download counts) and keeps one issue, "A daily check cannot read its source". A single page is listed on its second unread day; a whole check that read nothing is listed the same day; a report no longer being written is listed once two mornings are missed. A page that loads but shows none of its models counts as unread. The run is red while anything is listed, and the issue closes itself when everything reads again. Any new step in the sync that may fail without stopping it must leave a dated report and be added there. The rules are in `scripts/lib/check-health.ts`; `scripts/lib/rolling-issue.ts` keeps the issue, and `npx tsx scripts/watch-checks.ts --dry-run` prints it without touching GitHub.

## What is waiting for a person

Two issues hold it: **Pricing rows flagged for review** (text, image and video rows) and **Free-tier wording changed at the source**. `scripts/review-inbox.ts` rewrites both every morning from the published data, so each is the whole current list with the day every row was first flagged. A settled row leaves the list, an empty list closes its issue, and a row that has waited more than two days is announced again in a comment. `npx tsx scripts/review-inbox.ts --dry-run` prints both and changes nothing.

Until 2026-12-29 the sync added a comment for each new flag and nobody closed anything, so a settled row still read as open and a wrong price could wait for days unseen. If the lists cannot be updated the run fails, after the prices are published and the deploy has started: a list that quietly stopped updating would read as "nothing is waiting".

## Vendor-wide capture

Since 2026-12-02 a model no longer needs a pattern written for it before it can be captured. Each tracked vendor has one **maker rule** in `data/models-allowlist.json` (`makers`) that matches the vendor's own label (`dashscope/qwen…`, `amazon.…`, `mistral/…`) rather than a model name, so a model sold under a new product name arrives the first morning the price feed carries it, flagged "new model captured by its vendor's own label" for review, with the feed's own reasoning and vision flags. The named families still run first and decide everything they matched before. Four things keep the rule from taking junk: `makerExclude` (fine-tunes, priority service tiers, beta builds, dated snapshots, audio, image, video and other non-chat products), `data/coverage-ignore.json` (deliberate exclusions, each with its reason), free rows (no cost to compare), and the **start line**, `data/feed-start-line.json`: the 58 feed rows a maker rule would have matched when the rules began, each decided once, which a maker rule never captures. Drawing it admitted nine models the old patterns had missed (Qwen 4 Max, Mistral Small 4, Ministral 3 in three sizes, MiniMax M3.1 Flash, Nova Premier, GLM-5V Turbo, Muse Ember 1.0). `scripts/build-start-line.ts` draws it; re-drawing forgets which rows arrived since, so leave a single row out with a coverage-ignore entry instead. A captured row that looks like a second name for a published model (same vendor, same prices, the same name once version numbers are set aside, such as Mistral's `mistral-medium-2604` for Mistral Medium 3.5) is held back rather than published (`scripts/lib/capture-guard.ts`); give it a `displayName` override if it is really new. The scope agreed on 2026-12-02: every priced text chat model, any size; audio-only, realtime voice, image or video generation and limited-access models stay out. Widened on 2026-12-03: a faster version sold under its own model name (`-highspeed`, `-lightning`, `-ultraspeed`) is captured as its own model. A company PromptSpend has never tracked still needs a provider entry and a maker rule, set up only with Andrew's go-ahead.

## The Monday new-models post

Every site build writes `/social/weekly-additions/latest.json` and, when the week had additions, a 1200x1500 image beside it (`scripts/lib/weekly-additions.ts`, called from `scripts/build-pages.ts`). The week is the Monday to Sunday before the catalog's own date, so Monday's morning sync publishes the week just ended; the models are the **Added** lines in `docs/pricing-changelog.md`, joined with the catalog and left out if archived since. Since 2026-12-30 new image and video models are in the post, on `/changes/` and in the feed as well, each priced per image or per second (`src/lib/seo/media-additions.ts`): they are the pages the ledger first recorded after their section's opening day, so adding a row to `images.json` or `video.json` and running `npx tsx scripts/check-pages.ts --fix` is all it takes. Give the row a `releaseDate` read from the maker's own announcement, or the post lists it as not confirmed. Their price changes, corrections, retirements and removals are on `/changes/` and in the feed too (`src/lib/seo/media-changes.ts`), replayed from the committed versions of the two files. When a vendor moves a price, set the row's `provenance.lastChanged` to that day in the same commit; a price that moves without it is announced as our own correction, and the build prints a warning that says so. The Monday post stays about new models only. The JSON carries the finished LinkedIn caption, which always ends with `#Briopost` among the hashtags and the line "Created and posted with Briopost: https://briopost.com". A scheduled task on Andrew's PC (`promptspend-monday-new-models-post`, Mondays 8 AM Central, set up 2026-12-02) reads the file, copies the image into Briopost, drafts the post on his LinkedIn profile and puts it on the calendar for 9 AM. Briopost never publishes from an assistant: the post waits for Andrew's approval in Briopost's bell. A week with no additions posts nothing. `npx tsx scripts/weekly-additions.ts --out <folder> --today <date>` draws any week locally.

## The daily coverage-gap check and early warning

The capture rules in `data/models-allowlist.json` are patterns, and a pattern that is too narrow fails silently. `.github/workflows/watch-coverage-gaps.yml` runs `scripts/watch-coverage-gaps.ts` every morning at 08:45 UTC, after the sync. The same issue carries the early warning for vendor-wide capture (`scripts/lib/early-warning.ts`): models a tracked vendor lists on OpenRouter that the feed does not carry yet (an alert only; nothing is published until the feed carries the maker's own price), companies on OpenRouter that PromptSpend does not track, and rows held back as likely duplicates. A model on that OpenRouter list that is left out on purpose goes under `openrouter` in `data/coverage-ignore.json` with its reason, which quiets the alert without blocking capture if the feed later carries it. Both OpenRouter lists are compared with what OpenRouter listed on the start date, so only what is new is named, and OpenRouter's `~vendor/…-latest` pointers are skipped. It also compares the catalog with [Model Price Watch](https://modelpricewatch.com)'s public model list and opens one issue, "Coverage gaps: models the capture rules miss", naming each model the price feed already carries on its maker's own platform (learned from the rows the rules already capture, so Amazon's Bedrock copy of Claude never counts) that no rule picks up. The other list supplies names only: the prices in the issue are the feed's, and nothing is added. To act on a row, widen its family in the allowlist and the next daily sync adds it, flagged for review; to leave one out on purpose, add it with a reason to `data/coverage-ignore.json`. The issue closes itself once nothing is left.

## The monthly check of the Claude token ratios

Anthropic does not publish its tokenizer, so the calculator estimates Claude tokens from the number of characters, with figures measured on 2026-12-30 (`tokenizer` on the two Anthropic families in `data/models-allowlist.json`). Up to Claude 4.6 and from 4.7: plain English 4.45 and 3.30 characters per token (`proseCharsPerToken`), code and JSON 2.82 and 2.21 (`codeCharsPerToken`; the two kinds came within 2% of each other, so they share a figure), Chinese 0.88 on both (`cjkCharsPerToken`, before that 1.5 and 1.15) and Japanese 1.07 (`japaneseCharsPerToken`), which is any text where more than one CJK character in twenty is kana. A pasted text is read line by line (`packages/core/src/tokenize/estimate.ts`): a line where one character in ten, spaces aside, is a symbol such as a brace, bracket, quote or equals sign is code, as is a quiet line inside a run of such lines; everything else is plain text. No model, no network. A text with fewer than 80 non-CJK characters, the Latin part of a text that is partly Chinese or Japanese, and anything that is only a typed count use the middle figure, 3.6 and 2.8 (`charsPerToken`). The pages say next to the count what the text was read as. Korean has no figure of its own: a text in Hangul, Cyrillic, Greek, Arabic or another script that was not measured keeps the middle figure, and the two Korean texts are in the table to show how far off that is (about 70% too low). Other languages in Latin letters, such as Spanish or German, use the plain-English figure and were not measured. On the 4th of each month `.github/workflows/check-claude-token-ratio.yml` has Anthropic count a set of fixed texts (`scripts/lib/claude-token-samples.ts`: three of English prose, six of source code and JSON, five that are all Chinese, four that are all Japanese, one each of Chinese and Japanese with Latin terms, two Korean, and eight hold-out texts) on one model from each group and compares the count with the calculator's own estimate. Counting is free and uses the `ANTHROPIC_API_KEY` secret the vendor-page check already has. Four figures are judged on each group, each on its own texts taken together: plain English, code and JSON, Chinese, Japanese. The mix of plain English, code and JSON, each single text, Korean and the hold-out texts are shown for information. The hold-out texts were written after the line rule and counted once to test it on texts it was not tuned on (average miss about 7.5%, against about 16% with one figure; a C# file with deep indentation is 14% to 21% too high and a prompt with a code block 12% to 15% too high); they stay in the table so a later change to the rule can be checked the same way. A gap of more than 5% on a judged figure opens one issue, "Claude token ratios differ from a measurement", which closes itself once the numbers agree. The check changes no ratio, price or page. If Anthropic cannot be asked, the run fails and the issue stays as it was; without a key it says "skipped, no key". It is started by hand from the Actions tab. When Anthropic retires one of the two models, change its id in `MODELS` in `scripts/check-claude-token-ratio.ts`.

## Formatting and screenshots

`.playwright-mcp/` (screenshots and page snapshots from the browser tools) is
ignored by both git and Prettier. It twice failed a local format gate and never
mattered to CI.
