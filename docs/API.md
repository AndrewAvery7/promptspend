# The public pricing API

`promptspend.dev` is the developer hub: a keyless, CORS-open JSON API over the
pricing catalog, plus the documentation for it. This file is the architecture,
the runbook for switching it on, and the reasoning behind both.

The code is `api/` — a Cloudflare Worker with **no D1, no KV and no secrets.**
Its only bindings are two request counters (see [Fair use](#fair-use)). It reads
public files and serves them back in several shapes. Anything it cannot reach is something it cannot leak.

---

## Why this and not a redirect

The most valuable thing this project owns is not the calculator. It is a
machine-readable LLM pricing catalog that re-checks itself every morning and
shows its sources. Nothing else free does that reliably.

Published as a documented, versioned, keyless API, that catalog becomes
something other developers depend on — and link to, from README files, blog
posts and answers. Editorial links from technical sites are the strongest
organic ranking signal there is and the hardest one to buy. A 301 to
`promptspend.com` earned none of them.

**The rule that must not be broken:** `.dev` never hosts a copy of the `.com`
content. Two hosts serving the same words compete with each other and split the
ranking. Distinct purpose, distinct content, canonical tags pointing at
themselves, cross-links between them.

---

## Endpoints

| Endpoint                        | Returns                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /`                         | The developer hub (HTML)                                                                         |
| `GET /status`                   | Whether each PromptSpend service works right now, for a person (noindex, no tags, no script)     |
| `GET /v1/models`                | Every model in full                                                                              |
| `GET /v1/models/:id`            | One model; 404 if unknown                                                                        |
| `GET /v1/models/:id/history`    | Every recorded price change for one model, oldest first, retired models included                 |
| `GET /v1/changes`               | What changed since `?since=`, newest first (default 30 days); `?change=` and `?provider=` filter |
| `GET /v1/providers`             | Every provider, with a model count                                                               |
| `GET /v1/prices`                | Flat rows — one per model, with rates, limits, source, confirmation date and review flag         |
| `GET /v1/prices.csv`            | The same rows as CSV, RFC 4180; a cell a spreadsheet would run as a formula is neutralized       |
| `GET /v1/health`                | Whether a valid catalog is readable, and how many rows are flagged                               |
| `GET /badge/:id.svg`            | An embeddable price badge for one model — price and confirmation date                            |
| `GET /badge/:id.json`           | The same badge as a shields.io endpoint (`img.shields.io/endpoint?url=`)                         |
| `GET /embed/calculator/`        | The calculator other sites can frame (HTML, noindex, no tags); how to use it is on `/embed/`     |
| `GET /openapi.json`             | OpenAPI 3.1, with the server URL taken from the request                                          |
| `GET /llms.txt`                 | The same index in the form an agent reads first                                                  |
| `GET /robots.txt`               | Allow fetching; `/v1/` stays out of search via `X-Robots-Tag`                                    |
| `GET /sitemap.xml`              | The single indexable developer-hub URL                                                           |
| `GET /.well-known/security.txt` | How to report a vulnerability (`src/lib/securityTxt.ts`)                                         |
| `GET /style.css`                | The developer-hub stylesheet                                                                     |
| `POST /mcp`                     | The hosted MCP server (Streamable HTTP, stateless, JSON-RPC)                                     |

`/v1/models`, `/v1/prices` and `/v1/prices.csv` accept `?provider=`, `?status=`
and `?aliases=include`. Routing aliases are excluded by default so one
purchasable model is never counted twice.

When an automated source stops listing a model, the retained last-known row is
both marked `provenance.stale: true` and demoted from `status: "current"` to
`"legacy"`. Raw consumers may therefore use `status` safely without knowing the
provenance schema; clients that display evidence should still surface the stale
flag and review note. If the feed recovers, the pipeline restores the row's
prior status.

### Errors

`{ "error": "a sentence", "code": "model_not_found", "docs": "https://promptspend.dev/#errors" }`.
The sentence may be reworded; the code may not. Codes live in one list,
`ERROR_CODES` in `src/http.ts`, and the hub's table and the OpenAPI description
are built from it. Errors are never cached.

A parameter an endpoint does not have is a **warning, not an error**: the answer
carries `warnings` and `X-PromptSpend-Warning`. It used to be ignored in silence,
so `?limit=5` looked as if it worked. Refusing it would break callers that add a
cache-buster, `scripts/check-public-api-parity.py` among them.

### Fair use

120 requests a minute per address to `/v1/`, 600 calls a minute to `/mcp` (each
call in a batch counts), then 429 with `Retry-After`. The numbers are in
`src/limits.ts` and `wrangler.jsonc`, and a test compares the two. Three things
to know before changing them:

- Counting is Cloudflare's rate-limiting binding: approximate, per location, and
  forgotten after a minute. It bounds a runaway script; it is not a quota.
- `/mcp` gets more because claude.ai and ChatGPT call from their own servers, so
  thousands of people can share an address. Badges get no limit at all because
  GitHub's image proxy fetches everybody's.
- It fails open. A limiter that is missing or broken lets requests through and
  writes a warning to the log, because a public price list being down is worse
  than a caller being fast.

`/mcp` also refuses a body over 64 KB (413) and a batch over 20 calls (400), and
reads the catalog once per request however many calls the request holds.

### Stability promise

Within version 1, fields and endpoints are added but never removed or renamed,
and new CSV columns go at the end. Anything that has to go is announced on the
hub's changelog (`API_CHANGES` in `src/docs.ts`) at least 90 days ahead. Add a
line there in the same pull request as any change to a response.
`src/contract.test.ts` calls every endpoint and fails when an answer and
`openapi.json` disagree, in either direction.

### Deliberate choices worth not undoing

- **An ETag is a hash of the body**, not of the address and the catalog's
  timestamp. A promotion ends at midnight without the catalog changing, and the
  old tag told a polite caller that nothing had.

- **`Access-Control-Allow-Origin: *`**, where the alerts API allowlists origins.
  The difference is what is at stake: that API accepts an email address, so a
  page anywhere on the web must not be able to submit one on a visitor's behalf.
  Every endpoint here is a read of data that is already public; `/mcp` accepts
  a POST body but stores nothing and keeps no state, so a cross-origin caller
  can do nothing a direct caller cannot. Being callable
  from any page is not a weakness of the design, it _is_ the design.
- **No key.** A key would create an account system, a support burden and a
  database, to gate data that is published at a URL anybody can read.
- **An unknown endpoint 404s before the catalog is read.** A typo in a URL
  should not be able to report 503 because the origin happened to be down.
- **The OpenAPI `servers` URL comes from the request**, so a `workers.dev`
  preview or `wrangler dev` never hands a generated client a production URL.
- **`/badge/` sends `Cache-Control: no-cache`, not the five-minute policy every
  other endpoint gets.** A badge is fetched by GitHub's Camo proxy on someone
  else's README, and Camo does not send conditional-request headers back here
  to revalidate against — `no-cache` forces it to check on every fetch instead
  of serving a cached image with a stale confirmation date on it. An unknown
  model id still renders a plain gray badge rather than 404ing: a broken image
  in somebody else's README is how a badge gets removed, not fixed.

---

## License of the answers

The API's answers are released under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (since 2026-10-30),
and so, since 2026-12-29, is every other data file PromptSpend publishes. The
one statement of it in code is `src/lib/license.ts`; every `/v1/` response says
it in a `Link: <…>; rel="license"` header.
Use them for anything, including commercially, and credit PromptSpend with a
link to <https://promptspend.com> wherever you show or republish them, for
example "Prices: PromptSpend (promptspend.com)". The badge carries its own
credit. The code is MIT, like the rest of the repository.

---

## Where the data comes from

The catalog is **fetched from `promptspend.com` at request time**, not bundled
into the Worker.

Bundling would be faster and would mean the API is only as fresh as its last
deploy. Prices change on a daily cron that has nothing to do with this Worker,
so a bundled copy would need a deploy every morning to stay true — and the
failure mode of forgetting is an API confidently serving last week's numbers.

Fetching costs one origin request per edge location per five minutes.

There is deliberately **no bundled fallback**. A snapshot baked in at deploy time
could be months old, and "here are some prices, they might be from March" is
worse than an honest 503. What there is instead: a validated edge-cached copy
retained for a day. If the origin briefly fails, that copy may be served only
inside the API's 48-hour freshness ceiling and is labeled with
`X-PromptSpend-Stale: true`. Beyond that ceiling the API fails honestly with 503. Stale and dated beats absent; stale and undated does not.

Every fetched catalog is run through `validateCatalog` — the same rules the site
enforces at load — before anything is served. An API that will serve whatever
its upstream hands it has no more integrity than that upstream.

---

## Going live

**Status: live since 2026-08-02.** Everything below is done — `promptspend.dev`
serves this Worker today, as [DOMAINS.md](DOMAINS.md) records. It is kept as the
runbook for a redeployment, a second environment, or a rollback, and written in
the present tense for whoever has to run it again.

The Worker is written, tested and deploys with one command. Three things have to
happen in Cloudflare first, and **the first one is not optional**.

### 1. Narrow the existing redirect rule — _yours to do_

`promptspend.dev` currently 301s to `promptspend.com` via a Redirect Rule.
**Rules run before Workers**, so while that rule matches the apex, this Worker
will never see a request.

Cloudflare → `promptspend.dev` → **Rules → Redirect Rules** → edit the existing
rule:

- Change the expression from hostname **equals `promptspend.dev`** to hostname
  **equals `www.promptspend.dev`**
- Change the target to `https://promptspend.dev` (preserving path and query)

That single edit frees the apex. The Worker itself redirects `www` to the apex
(since 2026-12-28), so the rule is optional once the Worker is deployed.

### 2. Deploy

```bash
cd api && npx wrangler deploy
```

`wrangler.jsonc` declares `promptspend.dev` as a custom domain, so the deploy
creates the DNS record and the certificate itself.

### 3. Check

```bash
curl -s https://promptspend.dev/v1/health
curl -sI https://promptspend.dev/ | grep -i content-security-policy
```

`/v1/health` should report `ok: true`, a `generatedAt` matching the site, and a
`needsReview` count. If it reports 503, the origin fetch failed — check that
`https://promptspend.com/data/pricing.json` is reachable.

### 4. Tell the search engines about the hub

Add `promptspend.dev` to Google Search Console and Bing Webmaster Tools as its
own property. It is a separate site with separate content, and it will not
inherit anything from the `.com` property.

---

## Crawl policy

`robots.txt` here is permissive on purpose, and it took a wrong turn first.

It originally carried `Disallow: /v1/`, to keep thin JSON out of search results.
Reasonable intent, wrong mechanism: **`robots.txt` governs fetching**, and
assistants routinely apply it to user-initiated requests as well as to crawls.
An API built to be called by agents was telling those agents not to call it.

Keeping JSON out of a search index is what `X-Robots-Tag: noindex` is for —
fetch it freely, just do not list it. That header is applied to every `/v1/`
response in one place (`finishData` in `src/index.ts`), because a header
that has to be remembered is one that will be forgotten the next time an
endpoint is added. The documents — the hub, `openapi.json`, `llms.txt` — stay
indexable, because being found is their whole job.

The content signals are equally deliberate:

```
Content-Signal: search=yes, ai-input=yes, ai-train=yes
```

These are the vendors' own published list prices, republished under CC BY
4.0. There is nothing to reserve, and a price learned in a training crawl is wrong within
the year anyway. Saying yes explicitly beats silence, because silence is what
makes a crawler guess.

> **Cloudflare's Managed robots.txt overrides this at the zone level.** When it
> is enabled on `promptspend.dev` it prepends its own block — including
> `Disallow: /` for GPTBot, ClaudeBot, Google-Extended, CCBot and five others,
> and a contradicting `ai-train=no` signal. A per-agent group beats the `*`
> group, so the Worker cannot and should not fight it: the setting is the
> owner's voice too. Decide it in **Cloudflare → promptspend.dev → AI Crawl
> Control**, not here.

## Rollback

Reversible without data loss, because there is no data.

- **Take it down:** widen the Redirect Rule back to hostname equals
  `promptspend.dev`. Rules run first, so the Worker stops receiving traffic
  immediately and nothing needs to be deleted.
- **Undeploy:** `npx wrangler delete` in `api/`. The DNS record Cloudflare
  created for the custom domain goes with it.

---

## A note on the two API hostnames

`api.promptspend.dev` is the **alerts** API — push subscriptions, email
preferences, the notify webhook. It is origin-restricted and holds a database.

`promptspend.dev` is this one — public, keyless, no database; every endpoint a read.

The naming reads backwards, and it is not worth fixing: `api.promptspend.dev` is
baked into the deployed site's configuration, its Content Security Policy and
every existing push subscription, and renaming it would invalidate all three to
buy nothing but a tidier hostname.
