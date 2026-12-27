# Deferred

Work that was proposed, considered and deliberately not done yet — with the
reason, so it is a decision rather than a gap somebody rediscovers.

Two of these are **waiting on search data**, and that wait is the point: keyword
work done against guesses is worth much less than the same work done against a
week of real impressions.

---

## Waiting on Search Console data

**Keyword research, then the next batch of pages.** The 159 generated pages went
live 2026-08-02. Search Console needs roughly a week to accumulate impressions
before any of it means anything. What to look for when it does:

- Queries already ranking 5–20. A page that nearly ranks needs editing, not a
  sibling — that is the cheapest traffic available.
- Queries with impressions and no matching page. That is the brief for the next
  batch.
- Which of the three page types earns clicks. Build more of what works rather
  than more of everything.

**Whether the page set is too thin anywhere.** Watch Indexing → Pages. An
indexed count below 160 is normal selectivity, not a fault — Google is
deliberately choosy with programmatically generated pages. Large counts under
_Duplicate, Google chose different canonical_ or _Crawled – currently not
indexed_ are the two signals that would mean a real content problem.

Checked 2026-08-17: 144 indexed / 39 not indexed. Zero pages under _Duplicate,
Google chose different canonical than user_ — that risk hasn't materialized.
_Crawled – currently not indexed_ is 12 pages, the largest single reason, and
the comparison-pages hypothesis above turned out wrong: 8 of the 12 are single
`/models/` pages (`o1`, `deepseek-v4-pro`, `zai-glm-4-6`, `gemini-3-5-flash`,
`claude-opus-4-1`, `minimax-m2`, `minimax-m2-5`, `moonshot-kimi-k2-thinking`)
and only 4 are `/compare/` pages. All 12 were last crawled Aug 14–15, roughly
two weeks after the 8/2 launch, so this may still be new-site indexing lag
rather than confirmed thin content — recheck next month before assuming a
content fix is needed.

The weekly `promptspend-seo-review` scheduled task carries both.

---

## Considered and rejected, for now

**Per-model Open Graph images.** All 159 pages share one social card. Generating
159 at build time is real work for a modest gain, and there is no evidence yet
that these pages are shared enough for it to matter. Revisit only if referral
traffic from social says otherwise.

**A `vendorId` field on each catalog row.** The catalog's ids are not uniformly
the ids that appear in source code. Some are exactly what the vendor calls the
model — `gpt-5.6`, `claude-sonnet-5`, `o3` — and some carry the upstream feed's
routing prefix: `gemini-gemini-2.5-flash`, `deepseek-deepseek-v3.2`,
`xai-grok-4.5`, `zai-glm-5`, `moonshot-kimi-k2.6`.

Nobody writes the prefixed form. The VS Code extension has to match what is
written, so `vscode/src/vendor-ids.ts` strips known prefixes and a test fails the
build when the catalog grows a family nobody has classified — a loud failure
rather than the quiet one it replaced, which was matching OpenAI and Anthropic
and silently missing every other provider while looking like it worked.

The right home for this is the catalog itself: the sync pipeline knows the
upstream key it filtered on, so it could write the vendor-facing id beside it and
every consumer would stop guessing. Deferred because it is a schema change —
`SCHEMA_VERSION`, the validator, the sync pipeline and every reader — for a
problem one consumer currently solves with a list of eight prefixes and a test
that cannot go stale silently. Revisit when a second consumer needs it, or when
the prefix list stops being able to describe what the feed produces.

**Hand-adding models the feed does not carry.** Z.ai published GLM-5.2 and
GLM-5-Turbo while LiteLLM had neither. An override with a full `pricing` block
_can_ create a model the feed lacks — and that price then freezes, because no
feed row exists to correct it. Seeding from OpenRouter instead would publish a
reseller's price as the vendor's, which for these providers runs 20–50% adrift.
Missing a model for a few days costs less than publishing a number that is wrong
and cannot self-correct. See `$coverage` in `data/pricing-overrides.json`.

> **Superseded 2026-12-03.** The daily vendor-page check (`scripts/verify-vendors.ts`,
> live since 2026-09-05) re-reads every hand-entered price each morning and flags
> any disagreement, so a hand-entered price can no longer freeze unnoticed. The
> owner approved listing models straight from the vendor's page instead of
> waiting for the feed: 21 models and six companies were added that way on
> 2026-12-03. The reasoning above is kept as the record of why it was once refused.

> **Superseded 2026-10-05 and 2026-10-06.** The owner approved cookieless
> Cloudflare Web Analytics for the website on 2026-10-05, and on 2026-10-06
> decided to allow full analytics with cookies (behind a consent banner), the
> site's own scripts on every page, planning for accounts, and clearly labeled
> sponsors kept out of the price data. The promises quoted below have been
> rewritten. The reasoning is kept as the record of why it was once refused.
>
> **Addendum, 2026-10-24.** The analytics decision as recorded in the Phase 1
> tracker the same day was more specific than "behind a consent banner":
> Google Analytics 4 loads for every visitor with a visible, dismissible notice,
> and a one-line switch changes it to "only after Accept". That is what shipped
> on 2026-10-24, on promptspend.com only, with the default set to the notice
> (`ANALYTICS_REQUIRES_CONSENT = false` in `src/lib/analytics/config.ts`). The
> difference between the two records is noted here rather than either being
> rewritten: if the original "consent banner" wording is what was meant,
> flipping that switch is the whole code change.
>
> **Addendum, 2026-10-29.** Google Analytics 4 is paused (`GOOGLE_ANALYTICS_ENABLED = false`):
> the Analytics account it reported to no longer existed, so visitors were being told about a
> count nobody could read. The privacy page, README and SECURITY.md say so, and the page policies
> name no Google host. Turning it back on needs a new property, a new Measurement ID and those
> documents rewritten first.
>
> **Addendum, later 2026-10-29.** Back on: a new property owned by info@crestwood.holdings,
> Measurement ID `G-P27XJ53BH9`, with the account settings SECURITY.md records. The privacy page,
> README, SECURITY.md and ARCHITECTURE.md were rewritten in the same change.
>
> **Addendum, 2026-10-30.** The notice is removed (#347). Every footer links to the privacy page's
> on/off control ("Your privacy choices"); that control and Global Privacy Control are the only
> opt-outs. A regional consent default for the EEA, the UK and Switzerland was added and removed the
> same day (#349): every region now gets every consent type granted, with Google signals, ad
> personalization and user-provided data collection on. `ANALYTICS_REQUIRES_CONSENT` stays `false`.
>
> **Addendum, 2026-11-28.** Owner decision: the website also runs Ahrefs Web Analytics (promptspend.com
> only, no cookies) and carries the Ahrefs Webmaster Tools ownership tag (#407). It obeys the same on/off
> control and Global Privacy Control as Google Analytics, so those remain the only opt-outs and now cover
> both, and it skips any page whose address or referrer carries an alert key (`src/lib/analytics/ahrefs.ts`).
>
> **Addendum, 2026-11-29.** Owner decision (Andrew, asked to collect as much tracking data as possible and
> given the options): (1) the privacy page's on/off control and the footer's "Your privacy choices" link are
> removed, and Global Privacy Control is no longer honored, for Google Analytics and Ahrefs Web Analytics
> alike; a `declined` already stored in `ps.analyticsChoice` is ignored from now on rather than honored for
> ever. (2) Microsoft Clarity is added on every promptspend.com page for session recordings and heatmaps,
> told storage is granted in every region like Google Analytics, with every text input masked in the Clarity
> project and `data-clarity-mask="true"` on every box that can hold pasted text (`src/lib/analytics/clarity.ts`).
> (3) Kept, as confirmed: the alert link's private key is still stripped, and any page whose address or
> referrer carries it still skips Ahrefs and Clarity (`src/lib/analytics/private-key.ts`), as does a whole calculator
> visit that arrived with one (`src/main.tsx`); pasted prompt text
> is never sent to any service. Deferred by the same decision: an advertising ID in the mobile apps, and ad
> pixels. Known risk, accepted knowingly: with no opt-out and no Global Privacy Control, the site may not meet
> U.S. state privacy laws (California, Colorado and others) if PromptSpend ever reaches their thresholds; that
> is a question for a lawyer, not a code change.
>
> **Addendum, 2026-11-29 (later).** Owner decision: the deferred mobile ad-ID change is done in app 0.2.1. The
> iOS and Android apps send the advertising identifier with Google's ad storage, ad user data and ad
> personalization granted; on iPhone only after the person taps Allow on Apple's App Tracking Transparency
> prompt (asked once, a few seconds after launch, only while usage statistics are on). The in-app "Share usage
> statistics" switch stays: the store forms name it as the way to stop collection, and it removes nothing from
> people who leave it on. The App Store label now says the app tracks; Play declares the advertising ID.
>
> **Addendum, 2026-11-29 (ad pixels).** Owner decision: the website loads the Meta Pixel (dataset
> 1434431415502998, in a new "PromptSpend" Meta business portfolio with info@promptspend.com) and the LinkedIn
> Insight Tag (partner 10483892, in a new "PromptSpend" LinkedIn ad account tied to a new PromptSpend company
> page), for retargeting site visitors with ads. Page views only from our code (LinkedIn's tag adds button and link clicks), no advanced matching, never pasted text or an
> alert key; same skips as Clarity (`src/lib/analytics/ad-pixels.ts`). No ads are running and no payment method
> is on either account. Later the same day (Andrew: "do the same app tracking"), the sent price-alert sign-up became
> an ad conversion: Meta `Lead` and LinkedIn conversion 30794556 "PromptSpend price alert sign-up" (category Lead),
> event names only.
>
> **Addendum, 2026-11-29 (app 0.2.2).** Owner decision ("everything now", "add the Facebook SDK"): the apps add
> Microsoft Clarity (project "PromptSpend app" `zlda7pfgyc`, Strict masking, paused on price-alert management) and Meta's
> Facebook SDK (automatic install and app-open events, plus the
> price-alert sign-up as `fb_mobile_complete_registration` with no details), both behind the existing "Share usage
> statistics" switch, in `apps/mobile/src/lib/adTools.ts`. The ATT prompt now names Meta. LinkedIn has no mobile
> SDK, so app sign-ups count as Meta conversions only.
>
> **Addendum, 2026-12-26.** Owner decision: Microsoft Clarity and its one-time recording notice are removed from the
> iOS and Android apps. Google Analytics, the Facebook SDK and the website's Clarity stay as they are.

**Analytics on either host, for launch measurement.** Considered because a
launch is the one moment traffic is worth watching closely, and rejected
because the site made an explicit, unscoped promise not to. README.md:434
said "No accounts, no analytics, no cookies"; SECURITY.md:80's Data handling
section — which covers the whole project, not just the calculator page — said
"There is no analytics and no cookie"; the `og:description` every share
renders (index.html:52) tells the reader the same thing before they have even
clicked through. None of the three scope the promise to `promptspend.com`, so
it binds `promptspend.dev` too, not just the page people land on.

Both hosts also make the technical cost of breaking the promise visible rather
than free. `promptspend.com` is static on GitHub Pages, so its CSP is a
`<meta>` tag (`vite.config.ts`) with `script-src` already narrowed to `'self'`
plus `challenges.cloudflare.com` only when the alerts API is configured — an
analytics origin is not on that list and adding one is a deliberate,
reviewable diff, not an oversight. `promptspend.dev` is stricter still: it is
served by a Worker that sets a real header (`api/src/http.ts`), and that
header is `script-src 'none'` because the docs pages "have no scripts at all —
not even a data block." Putting a beacon there means weakening a header that
currently states, correctly, that the page cannot run a script — on a surface
that is an API reference, not the thing a launch post drives traffic to.

Checked rather than assumed: Cloudflare markets Web Analytics as
privacy-first, but its own setup docs
(`developers.cloudflare.com/web-analytics/get-started/`) never use the word
"cookieless" and make no privacy claim at all — that page is instructions
only. So "it's cookieless, Cloudflare says so" is not a citable fact from the
page a build would actually follow; treat it as marketing copy, not
documentation, if it comes up again.

Decision at the time (superseded by the notice above): launch measurement stays confined to the two instruments already in
place — Search Console (organic impressions and clicks, already tracked
weekly per the section above) and the GitHub traffic API (views, clones,
referrers, 14-day retention). That means no visibility into on-site
conversion, session paths, or which page a visitor left from, and that gap is
accepted rather than papered over. Revisit only if one of the hosts changes
CSP for an unrelated reason — the day either header moves is the day to
re-ask this question, not before.

---

## Genuinely not started

**Visual-regression tests** — the last quarter of a pre-publication audit
finding that asked for automated accessibility and visual coverage. Playwright
landed 2026-08-02 and covers layout at four viewports; axe landed 2026-08-03 at
WCAG 2.1 A/AA and immediately found two real defects, both scrollable regions
no keyboard could reach. What remains is screenshot diffing — the class of
change that leaves a page accessible, correctly sized and semantically valid
while making it look wrong.

Deferred rather than done because a screenshot suite has a real running cost:
every intended visual change becomes a diff to review and a baseline to
re-approve, across four viewports and two themes. That is worth paying once the
design stops moving, and it has been moving weekly.

**Launch marketing.** Show HN, the developer communities, the newsletters that
cover LLM tooling. Now genuinely ready, which it was not before the pages, the
API, the MCP server and the VS Code extension existed — four surfaces that give
the same catalog four different ways to be found, and a story about provenance
that is easier to tell with all of them in place than with any one.

Nothing has been posted. One piece of the preparation is done and written up in
`LAUNCH.md`: **the link preview is verified on every surface it will be posted
to** — ten crawlers, the page and the image under each, the two non-canonical
hosts, the Marketplace listing, and Hacker News, which renders no card at all
and never will. It found two things. The social card's mid and frontier figures
matched no model in the default selection — not at today's catalog and not at
the one it was drawn against, so they were never true rather than merely stale;
that is fixed, and `npm run check:social-card` now recomputes them through the
real engine so the next drift is loud. The repository's own social preview
image answers 403, so every share of the _repository_ link — the likelier of the
two links at an open-source launch — renders with a missing picture. That one
needs a manual re-upload in repository settings; there is no API for it, and it
is the remaining blocker on this item.

**A cost-diff GitHub Action.** A check that comments on a pull request when it
changes what an LLM call will cost — the extension's per-line reading, applied
to a diff. Deliberately waiting rather than rejected: it is the same scanning
and pricing work `vscode/` already does, and building the reusable half twice
would be the waste. Revisit once the extension's scanner has had real use and
its rough edges are known rather than guessed at. A reminder is set for
2026-08-25.

**The 27 rows still sourced from LiteLLM.** A verification pass on 2026-08-03
took vendor-sourced coverage from 16 of 70 to 43, and `verifiedUrl` from 17 to
44, by reading Anthropic's, OpenAI's, Google's, xAI's and DeepSeek's own pricing
pages. All 27 figures matched the feed exactly.

What remains is not laziness but absence. All 27, by family, so the list is the
whole of it rather than a sample:

- **No first-party pricing page carries them at all** — Mistral Large 3 and
  Medium 3.5, Command A, three Kimi rows, four MiniMax rows, GLM-5-Code, and the
  two Amazon Nova rows.
- **Missing from the page that carries their siblings** — Gemini 3 Pro Preview
  and 3.1 Flash Lite Preview, Grok 2, 3, 4 and 4.1-fast, DeepSeek R1, V3 and
  V3.2, and four DashScope Qwen rows.
- **One is an alias**, `gpt-5.6`, which inherits from its target and is not a
  row anyone has to verify separately.

Aggregator sites have numbers for all of them, and that is precisely the source
this catalog refuses. These rows stay honestly labeled `litellm` until a
first-party page carries them.

A second attempt on 2026-08-03 went past the pricing pages to each vendor's
model documentation — `docs.mistral.ai` models overview, `docs.cohere.com/docs/models`,
Alibaba Model Studio's model list, Kimi's per-model pages and the AWS Bedrock
pricing page. **None publishes a per-token rate for the models in question.**
Two independent passes is enough to call this an upstream gap rather than a
search problem; do not spend a third on the same URLs. The realistic unlocks are
a vendor publishing a pricing page, or the model appearing in a source the
catalog already accepts.

**Six standing price flags.** DeepSeek R1 (gone from DeepSeek's current pricing
page, consistent with it being marked legacy here), MiniMax M2.5, Kimi K2.6 and
three DashScope rows. Their first-party pricing pages defeated an initial
attempt; the aggregator sites that do carry numbers are not a source this
catalog accepts. The weekly `promptspend-verify-price-flags` task retries.

**Tightening DMARC further.** `p=reject` is already the strong setting, so this
is close to done and low value.

**Sending the mobile-launch announcement.** Resolved 2026-09-23 without being
built: the apps shipped, and the list held only the developer's own test
signup, so the list was closed and emptied instead. See the closed-list note in
[ALERTS.md](ALERTS.md).
