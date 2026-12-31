# Domains

PromptSpend owns two domains, and they do different jobs. This document is the
architecture, the cutover runbook, and the reasoning behind both.

---

## The architecture

**Status: live since 2026-08-02.** The cutover below is done; it is kept as the
record of how, and as the runbook for the next domain move.

| Host                  | Serves                        | Why                                                                  |
| --------------------- | ----------------------------- | -------------------------------------------------------------------- |
| `promptspend.com`     | The app + 159 generated pages | Canonical. Every link, every share, every search result points here. |
| `www.promptspend.com` | 301 → apex                    | One canonical host; two would split link equity.                     |
| `api.promptspend.dev` | The alerts API (`worker/`)    | Keeps API traffic and its CORS surface off the marketing domain.     |
| `promptspend.dev`     | The developer hub (`api/`)    | The public pricing API and its documentation — see [API.md](API.md). |
| `www.promptspend.dev` | 301 → `.dev` apex             | Same reasoning as `www` on the `.com` side.                          |

The `.dev` apex was a Cloudflare Redirect Rule to `.com` until the developer hub
existed. **Redirect Rules run before Workers**, so that rule had to be narrowed to
`www.promptspend.dev` before the Worker could see a request — the runbook is in
[API.md](API.md#going-live). The rule matched the hostname **exactly**, never
"all incoming requests", which is what kept it from taking `api.promptspend.dev`
down. The apex previously carried a single proxied A record to `192.0.2.1` — a
reserved documentation address that goes nowhere on purpose — because a Redirect
Rule needs _some_ proxied record before traffic reaches Cloudflare at all; the
Worker's custom domain replaces it.

**Since 2026-12-28 the hub's Worker does the `www` redirect.** The narrowed rule
never worked: `www.promptspend.dev` had no DNS record, so the name did not resolve
and no request reached the rule. `www` is now a second custom domain in
`api/wrangler.jsonc`, which creates the record and the certificate, and
`wwwRedirect` in `api/src/index.ts` sends every path to the apex.

### Certificates

**Status: changed 2026-10-24.** Both `promptspend.com` and `www.promptspend.com`
are proxied through Cloudflare (orange cloud) in front of GitHub Pages, and the
zone's SSL/TLS mode is pinned to **Custom → Full**. The cutover table further
down shows grey clouds; that was the original state, not the current one.

| Hop                       | Certificate                                      | Renews                                    |
| ------------------------- | ------------------------------------------------ | ----------------------------------------- |
| Visitor → Cloudflare      | Cloudflare Universal SSL (Google Trust Services) | Automatically, from 30 days before expiry |
| Cloudflare → GitHub Pages | GitHub's Let's Encrypt certificate               | **Never, while the site is proxied**      |

Why it is shaped like this, in the order it was learned:

1. **The proxy is there for the visitor counter.** Since 2026-10-06 the apex has
   been proxied so Cloudflare Web Analytics can inject its beacon automatically
   (see `vite.config.ts` and the privacy policy, which names both companies).
2. **GitHub cannot renew a certificate for a proxied hostname.** Its Pages
   health check reports the apex as `is_https_eligible: false` because it
   resolves to Cloudflare, and the certificate it issued on 2026-08-02 is stuck
   in `bad_authz` and expires on 2026-10-31 16:44 UTC. Nothing watched for this;
   it was found by accident eight days out.
3. **So Cloudflare must accept an expired origin certificate.** That is what
   **Full** does: it encrypts the Cloudflare → GitHub hop but does not validate
   the certificate there. **Full (strict)** validates it, and would turn the
   expired certificate into an Error 526 for every visitor — and for the API,
   the apps, the MCP server and the VS Code extension, which all read
   `https://promptspend.com/data/pricing.json`. The mode was _Automatic_ (which
   had chosen Full); it is pinned to Custom so a later automatic scan cannot
   upgrade it to strict.
4. **`www` had to be proxied too.** It was DNS-only, pointing straight at
   GitHub, so after 2026-10-31 a visitor typing `www.` would have been handed
   the expired certificate directly. Proxied, it gets Cloudflare's certificate
   and GitHub's 301 to the apex still does the redirect.

The trade-off accepted with Full: Cloudflare does not prove it is talking to the
real GitHub on the inner hop. Traffic is still encrypted end to end.

**Watched by** the certificate step in `.github/workflows/freshness.yml`, which
checks the certificate a visitor sees on every public host each morning and
opens a `Certificate expiry alert` issue inside 14 days. It deliberately does
not check GitHub's inner certificate, which is expected to stay expired.

**If the proxy is ever removed** (grey cloud on both records, for example to
drop the counter), GitHub becomes eligible again: re-save the custom domain in
**Settings → Pages** to restart issuance, wait for the certificate, and only
then rely on it. Until it is issued, visitors would see GitHub's expired
certificate.

The naming reads backwards — `api.promptspend.dev` is the private alerts API and
`promptspend.dev` is the public one. It is not worth fixing: the first is baked
into the deployed site's configuration, its Content Security Policy and every
existing push subscription.

### What Cloudflare keeps, and for how long

| Address     | Kept                                  | Why                                            |
| ----------- | ------------------------------------- | ---------------------------------------------- |
| Pages       | 10 minutes, in the browser            | GitHub Pages' own answer; Cloudflare adds none |
| `/assets/*` | 1 year, in the browser and Cloudflare | A built file's name changes when its text does |

The one-year rule lives in the Cloudflare dashboard (**Caching → Cache Rules**).
On December 29, 2026 it also covered "not found" answers, so a file missing for a
moment could stay missing in a visitor's browser for a year. Two settings limit
it to real files:

1. In that Cache Rule, **Edge TTL → Status code TTL**: range 400 to 599, **no
   store**.
2. **Rules → Transform Rules → Modify Response Header**: when
   `starts_with(http.request.uri.path, "/assets/") and http.response.code ge 400`,
   set static `Cache-Control` to `no-store`. A Cache Rule cannot set the browser's
   time by status code, so this needs its own rule.

Then **Caching → Configuration → Purge Everything**, once. To check, ask for a
file that does not exist and look for `no-store`:

```bash
curl -sI https://promptspend.com/assets/not-a-file-$RANDOM.js | grep -i cache-control
```

Each release also keeps the scripts and styles of the last three days
(`scripts/keep-previous-assets.mjs`, listed in `/release-assets.json`), so a page
opened just before a release still finds its own.

### Why `.dev` is not simply a redirect

A redirect is the safe answer and it earns nothing. The most valuable asset this
project has is not the calculator — it is **a machine-readable LLM pricing
catalog that re-checks itself every morning and shows its sources**. Nothing
else free does that reliably.

Published as a documented, versioned, CORS-open JSON API, that catalog becomes
something other developers depend on: they link to it from blog posts, README
files and answers. Those are real editorial backlinks from technical sites,
which is the single strongest organic ranking signal there is and the hardest
one to buy. A redirect produces none of them.

`.dev` is also on the HSTS preload list — HTTPS is enforced by the browser
before the first request — which is exactly what you want for an API and
irrelevant for marketing pages.

**The rule that must not be broken:** `promptspend.dev` never hosts a copy of
the `.com` content. Two hosts serving the same words compete with each other and
split the ranking. Distinct purpose, distinct content, canonical tags pointing
at themselves, and cross-links between them.

The calculator for other sites, `/embed/calculator/`, is on this domain because
everything on the `.com` side refuses to be framed and stays that way. It is one
small tool, `noindex`, and not a copy of a page.

---

## Cutover runbook

Order matters. Flipping the site variables before DNS resolves will publish a
site that 404s its own JavaScript and a canonical tag pointing nowhere.

### 1. Add both zones to Cloudflare — _yours to do_

The deploy token has `zone (read)` and cannot create zones, and the nameserver
change has to happen at the registrar regardless.

1. Cloudflare dashboard → **Add a site** → `promptspend.com` → Free plan.
   Cloudflare scans and imports whatever DNS exists, including the TXT record
   GitHub used for verification. **Check that record survived the import.**
2. Repeat for `promptspend.dev`.
3. Cloudflare shows two nameservers. Set them at the registrar, replacing what
   is there.
4. Wait for the zone to read **Active** — usually minutes, occasionally hours.

### 2. DNS records for the site

On `promptspend.com`:

| Type  | Name  | Value                    | Proxy        |
| ----- | ----- | ------------------------ | ------------ |
| A     | `@`   | `185.199.108.153`        | **DNS only** |
| A     | `@`   | `185.199.109.153`        | **DNS only** |
| A     | `@`   | `185.199.110.153`        | **DNS only** |
| A     | `@`   | `185.199.111.153`        | **DNS only** |
| AAAA  | `@`   | `2606:50c0:8000::153`    | **DNS only** |
| AAAA  | `@`   | `2606:50c0:8001::153`    | **DNS only** |
| AAAA  | `@`   | `2606:50c0:8002::153`    | **DNS only** |
| AAAA  | `@`   | `2606:50c0:8003::153`    | **DNS only** |
| CNAME | `www` | `andrewavery7.github.io` | **DNS only** |

> **Grey cloud, not orange.** Proxying GitHub Pages through Cloudflare breaks
> the certificate challenge GitHub uses, and produces redirect loops when
> Cloudflare's TLS mode and GitHub's HTTPS enforcement disagree. Every other
> site on this account is already DNS-only for the same reason.
>
> **Update 2026-10-06:** the table above is the original cutover state. The
> live apex now answers with `Server: cloudflare` and GitHub's request headers
> together, i.e. it is proxied in front of GitHub Pages, which is how Cloudflare
> Web Analytics' automatic setup injects its beacon (see `vite.config.ts`). The
> privacy policy therefore names both: GitHub Pages hosts, Cloudflare serves.
>
> **Update 2026-10-24:** `www` is proxied as well, and the SSL/TLS mode is
> pinned to Full. The certificate challenge this callout warns about did break:
> GitHub's certificate cannot renew while proxied. Why that is now acceptable,
> and what watches it, is under [Certificates](#certificates).

Verify before continuing:

```bash
dig +short promptspend.com A
```

### 3. Point GitHub Pages at the domain

Repository → **Settings → Secrets and variables → Actions → Variables**:

| Variable    | Value                     |
| ----------- | ------------------------- |
| `SITE_URL`  | `https://promptspend.com` |
| `BASE_PATH` | `/`                       |

Then **Settings → Pages → Custom domain** → `promptspend.com` → wait for the
certificate check → tick **Enforce HTTPS**.

> **With Actions-based deploys, GitHub ignores the `CNAME` file in the
> artifact.** That is only honored for branch-based Pages. The custom domain
> has to be set in Settings (or via `PUT /repos/{owner}/{repo}/pages`), and
> **then the deploy must be re-run** — the domain does not start serving from
> the deployment that was already live. Skipping that second deploy leaves the
> apex returning 404 with a valid certificate and correct DNS, which is a
> thoroughly confusing place to end up. The artifact still emits a `CNAME`;
> it just is not what does the work.

Push anything to `main` (or re-run the deploy workflow) to rebuild with the new
values. Confirm with:

```bash
curl -s https://promptspend.com/ | grep -o '<link rel="canonical"[^>]*>'
```

### 4. Move the alerts API to `api.promptspend.dev`

In `worker/wrangler.jsonc`:

```jsonc
"routes": [{ "pattern": "api.promptspend.dev", "custom_domain": true }],
"vars": {
  "SITE_ORIGIN": "https://promptspend.com",
  "SITE_BASE_PATH": "/",
  "ALLOWED_ORIGINS": "https://promptspend.com,https://www.promptspend.com",
  ...
}
```

```bash
cd worker && npx wrangler deploy
```

Then set the repository variable `ALERTS_API` to `https://api.promptspend.dev`
and redeploy the site. That value feeds both the client and the generated
`connect-src`, so the Content Security Policy follows automatically.

### 5. The `.dev` apex

Originally a Redirect Rule to `.com`, so a bare `promptspend.dev` would not 404.
That was always a placeholder; it is now the developer hub, and the rule has been
narrowed to `www.promptspend.dev`. See [API.md](API.md#going-live).

### 6. Email

Email Sending requires the domain to use Cloudflare DNS, which step 1 arranged.

1. **Compute → Email Service → Email Sending → Onboard Domain** →
   `promptspend.com`. This adds SPF, DKIM, DMARC and the `cf-bounce` MX records.
2. Create an API token with **Email Sending: Edit**.
3. `cd worker && npx wrangler secret put EMAIL_API_TOKEN`
4. In `wrangler.jsonc`: `"EMAIL_TRANSPORT": "cloudflare"` and
   `"EMAIL_FROM": "alerts@promptspend.com"`, then deploy.

Send from `.com`, not `.dev`. Recipients recognize it, and the sending
reputation you build belongs to the domain people actually see.

### 7. Turnstile

Not optional once email is live — see [ALERTS.md](ALERTS.md#turn-on-turnstile).

### 8. Tell search engines

1. [Google Search Console](https://search.google.com/search-console) → add
   `promptspend.com` as a **Domain** property (verified by a TXT record, which
   is now easy since DNS is on Cloudflare).
2. Submit `https://promptspend.com/sitemap.xml`.
3. Same in [Bing Webmaster Tools](https://www.bing.com/webmasters) — it also
   feeds ChatGPT's browsing, which matters for a developer tool.
4. Leave the old GitHub Pages URL alone. GitHub redirects
   `andrewavery7.github.io/token-tally/` → the renamed repo → the custom domain,
   so the handful of existing links keep working.

---

## Rollback

Every step is reversible without data loss.

- **Site:** clear the `SITE_URL` and `BASE_PATH` variables and redeploy. The
  `CNAME` file stops being emitted and Pages falls back to `github.io`. The
  alerts service no longer accepts that address: add it back to `ALLOWED_ORIGINS`
  and `TURNSTILE_HOSTNAMES` in `worker/wrangler.jsonc`, or sign-ups there fail.
- **API:** remove `routes` from `wrangler.jsonc`, add `"workers_dev": true` and
  deploy; the `workers.dev` hostname is off while the Worker has routes (404 on
  December 29, 2026).
- **Email:** set `EMAIL_TRANSPORT` back to `console`. Flows keep working and log
  instead of sending.

---

## Inventory

Everything currently naming a host, so nothing is missed:

| Where                   | Setting                                                                    |
| ----------------------- | -------------------------------------------------------------------------- |
| Repo variable           | `SITE_URL`                                                                 |
| Repo variable           | `BASE_PATH`                                                                |
| Repo variable           | `ALERTS_API`                                                               |
| `worker/wrangler.jsonc` | `routes`, `SITE_ORIGIN`, `SITE_BASE_PATH`, `ALLOWED_ORIGINS`, `EMAIL_FROM` |
| `worker/src/fanout.ts`  | `List-Id` (`alerts.promptspend.com`)                                       |
| `api/wrangler.jsonc`    | `routes`, `CATALOG_URL`, `SYNC_STATUS_URL`, `SITE_ORIGIN`                  |
| `src/config.ts`         | `DEVELOPER_HUB_URL`, the footer link to `.dev`                             |
| `.env.local`            | `VITE_ALERTS_API` for local development                                    |
| `mcp/src/catalog.ts`    | `CATALOG_URL`                                                              |
| `mcp/src/tools.ts`      | the `promptspend.dev/v1/prices` hint in a tool response                    |
| `vscode/src/catalog.ts` | `CATALOG_URL`                                                              |
| `vscode/src/present.ts` | `SITE`                                                                     |

The site's canonical link, Open Graph tags, structured data, `robots.txt`,
`sitemap.xml`, `CNAME`, the 159 generated pages and the IndexNow submissions are
all **generated** from `SITE_URL`. They are not in this table because they cannot
drift.
