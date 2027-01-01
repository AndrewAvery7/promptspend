# Security policy

PromptSpend is a static site with no accounts and no login. No text a visitor
pastes into the calculator is sent anywhere, which removes most of the usual attack surface. The numbers and
models a visitor chooses are part of the page address, which Google Analytics receives on promptspend.com
(see Data handling). The pages
load from these remote origins: `https://launchnest.io` and `https://wellknown.network`, for one badge
image each (`img-src` only, no referrer), and `https://promptspend.dev`, this project's own developer hub, which
relays the live mcptry status badge so mcptry.com is never contacted by a visitor (`img-src` only; the relay
refuses anything that is not a small, plain SVG); `https://static.cloudflareinsights.com`, the Cloudflare Web
Analytics beacon (`script-src`), which reports only to the site's own
`/cdn-cgi/rum`, and reports a page's address without its query string or
fragment; and Google Analytics 4 (since 2026-10-29): `gtag.js` from
`https://www.googletagmanager.com` (`script-src`, and also `connect-src`
and `img-src`), reporting to the hosts in Google's own Content Security Policy guide for
Google Analytics with its advertising features: `https://*.google-analytics.com`
`https://*.analytics.google.com` (gtag.js picks the regional subdomain) and
the bare `https://analytics.google.com`, which that wildcard does not cover,
and, for Google signals, ad personalization and user-provided data,
`https://*.g.doubleclick.net`, `https://www.google.com`, `https://google.com`,
`https://adservice.google.com`, `https://pagead2.googlesyndication.com` and
`https://www.google.<country>` for each of Google's 186 country domains
(google.de, google.co.uk...), where a visitor's signals report goes
(`connect-src` and `img-src`; since 2026-10-30). Where the
alerts API is configured, Turnstile's `https://challenges.cloudflare.com` is
admitted too.

There are three servers, all Cloudflare Workers, and only one of them holds
personal data:

- **The opt-in price-alerts API** in [`worker/`](worker), on a D1 database
  holding email subscribers and push subscriptions. Small and deliberately
  boring, but it is a backend that stores personal data and can send mail, so it
  is squarely in scope.
- **The public pricing API** in [`api/`](api), serving `promptspend.dev`,
  including the hosted MCP endpoint `POST /mcp`. It is stateless and keyless —
  it holds no data and has no accounts — but it re-serves prices to callers who
  cannot see the catalog behind it, which puts it inside the blast radius of the
  first item below. `/mcp` accepts JSON-RPC tool calls (model names and workload
  numbers) from anyone, answers them from the public catalog, and stores
  nothing; it is the one part of this server that takes a request body.
  Its developer hub page `/` loads the website's visit-statistics and ad tags
  (Google Analytics, Microsoft Clarity, Ahrefs, Meta Pixel, LinkedIn Insight
  Tag) from the same-origin `/t.js` (owner decision 2026-11-29,
  `api/src/tracking.ts`); its policy header names exactly those hosts and no
  inline script. No other route carries them.
- **The apps' update server** in [`updates/`](updates), serving
  `updates.promptspend.dev`: signed app updates for the iPhone and Android
  apps. It keeps no record of who asks: its request logging is switched off
  (see the privacy policy, "App updates").

Two more surfaces re-serve those prices without being servers at all: the npm
MCP package ([`mcp/`](mcp), which runs on its user's machine) and the VS Code
extension ([`vscode/`](vscode)). Neither stores anything and neither accepts
input from anyone but its own user, but a
wrong price reaching either is the same class of bug as a wrong price on the
site, and reports about them belong here.

## Supported versions

The deployed site is built from `main`. There are no release branches and no
back-ported fixes: `main` is the supported version.

## Reporting a vulnerability

Either route works, whichever you prefer:

- **security@promptspend.com**
- GitHub's private vulnerability reporting — **Security → Report a
  vulnerability** on the repository

Please do not open a public issue with details in it.

Expect an acknowledgement within a few days. This is a small project maintained
in spare time, so please allow a reasonable window before disclosing publicly.

## What is in scope

- **Wrong prices, and anything that could make them wrong.** The pipeline
  publishes third-party data as fact. A way to get a bad number past the sanity
  rules, the schema validation or the review gate is the most serious class of
  bug this project has, even though it is not a "vulnerability" in the usual
  sense.
- **Anything that could transmit a pasted prompt.** Prompt text is the only
  sensitive data the page ever holds, apart from the bill checker's figures. The
  text is never sent anywhere. Microsoft Clarity would send Microsoft a 28-bit
  code worked out from any box of five characters or more, masked or not (found
  2026-12-29), so every text box carries `data-no-clarity="secret"`,
  which stops it (`src/lib/analytics/private-box.ts`). Microsoft does not
  document that, so `tests/browsers/real-tags.spec.ts` checks it with the real
  tags on each change and daily on the live site. The bill checker's boxes are in a sandboxed frame Clarity cannot
  open (`src/chrome/bill-check.ts`). The Content
  Security Policy is generated at build time (`vite.config.ts`) and opens
  `connect-src` only for named hosts: the alerts API, Turnstile, and the
  measurement and advertising services listed under [Data handling](#data-handling).
  A compromised dependency could not send text to a server of its own, but it
  could send it to an account of its own at one of those services. What keeps
  pasted text away from them is the code and its tests, not the policy.
- **The alerts API.** Specifically: forging or replaying a `/v1/notify` call;
  using a confirm, unsubscribe or preferences token for a purpose or a
  subscriber it was not issued for; subscribing an address somebody does not
  control; reading another subscriber's address or followed models; getting the
  worker to make a request to a host that is not a real push service; and any
  way to make it send mail beyond the rate limit and Turnstile check. Details
  and rationale are in [docs/ALERTS.md](docs/ALERTS.md).
- **Supply chain**: a dependency, a GitHub Action, or the LiteLLM/OpenRouter
  feeds being used to reach the deployed site. Actions are pinned to commit
  SHAs, install scripts do not run, a new release waits seven days before it is
  proposed, and a key reaches only the step that uses it; the pricing feeds are
  treated as untrusted input and cannot publish without passing validation.
- **Framing**: only one address may be shown inside another site's page, the
  calculator at `https://promptspend.dev/embed/calculator/`. It has no sign-up,
  no storage and no request, runs in a sandbox, and its one link opens a new
  tab. Any other address of ours that can be framed is in scope, and so is a way
  for that frame to reach the page around it. `scripts/check-framing.ts` asks
  the live sites every day.
- **Export safety**: the CSV export escapes and formula-neutralizes every field,
  on the site (`src/lib/engine/csv.ts`) and in the API (`api/src/catalog.ts`). A
  way past that is in scope.

## What is out of scope

- Denial of service against GitHub Pages.
- The Content Security Policy being in a `<meta>` tag. GitHub Pages cannot set
  headers. Cloudflare, in front of it, adds the ones a `<meta>` tag cannot carry:
  `frame-ancestors 'none'`, `X-Frame-Options`, `Strict-Transport-Security`,
  `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`. One of
  those going missing is worth reporting.
- Findings that depend on an attacker already controlling the visitor's browser
  or machine.

## Data handling

The website (not the VS Code extension, the MCP server or the API) counts
visits six ways (two of them advertising tags). Since 2026-11-29 (owner decision) none of them has an off
switch on the site, and none honors Global Privacy Control; a `declined`
stored by the retired privacy-page control is ignored. The iOS and Android apps report screen names and a fixed list
of actions to the same Google Analytics property through Firebase. Since 0.2.1
(owner decision 2026-11-29) they also send the advertising identifier with ad
storage, ad user data and ad personalization granted: on Android by default,
on iPhone only after the person taps Allow on Apple's App Tracking
Transparency prompt (`apps/mobile/src/lib/usageStats.ts`,
`apps/mobile/firebase.json`); their streams ("PromptSpend iOS", "PromptSpend
Android", Firebase project `promptspend`) are described in
`docs/STORE_RELEASE_PACKAGE.md`. Since 0.2.2 the apps also run Microsoft
Clarity (Strict masking, paused on alert management) and Meta's Facebook SDK
(on iPhone only after Allow) behind the same switch
(`apps/mobile/src/lib/adTools.ts`). From 0.2.7 the same switch covers Google's
crash reports (`apps/mobile/src/lib/crashReports.ts`): call stacks and device
details, never an error message or a copy of the app's memory.

- **Google Analytics 4** (owner decision 2026-10-06; live 2026-10-24, paused, back on 2026-10-29 with a new property) sets the
  cookies `_ga` and `_ga_P27XJ53BH9`. It runs on promptspend.com only, loads
  for every visitor with no notice (since 2026-10-30) and no off switch (since
  2026-11-29), whether or not the browser sends Global Privacy Control, or, with the
  one-line switch `ANALYTICS_REQUIRES_CONSENT` in `src/lib/analytics/config.ts`,
  only after _Accept_ (that switch covers Google Analytics only, not Ahrefs,
  Clarity or the Meta and LinkedIn tags). Since 2026-10-29 Google's advertising and
  measurement features are on (owner decision). PromptSpend's code sends `page_location` and
  `page_referrer` whole, query string and fragment included, minus the
  alert-link key named in `PRIVATE_ADDRESS_PARAMS` (`alerts`), which
  `src/main.tsx` also takes out of the address bar before Google Analytics
  starts (`src/lib/alerts/link-token.ts`). With the configuration and every
  page view it sends `page_type`, the kind of page, one label from the closed
  list in `src/lib/analytics/page-type.ts` (such as `comparison` or `model`)
  that the page itself declares (a page that declares none is sent as
  `other`, and `check:seo` fails the build for one). It also sends three key events,
  each with one fixed label or a catalog model id: `store_click` {store},
  `install_copy` {tool: mcp, api or vscode} and `model_added` {model_id}
  (`src/lib/analytics/events.ts`), and none while Google Analytics is off.
  Google signals and ad
  personalization are on and every consent type is granted, in every region
  (the EEA, the UK and Switzerland included; owner decision 2026-10-30). Pasted text is
  never passed to it (`src/lib/analytics/ga.ts`, with tests).
- **Cloudflare Web Analytics**: a cookieless beacon, injected by Cloudflare,
  that reports page address, referrer, country and timings to the site's own
  `/cdn-cgi/rum`. The policy admits its script origin
  (`static.cloudflareinsights.com`) but keeps `connect-src` closed to it.
- **Ahrefs Web Analytics** (2026-11-28): a script from `analytics.ahrefs.com`
  that is cookieless and sends the full address, title, referrer, languages,
  screen size, and clicked-link and form-action addresses. The policy admits
  that origin in both `script-src` and `connect-src` (it reports to the same
  host), which, as with Google's hosts, means a script that got onto the page
  could post to an Ahrefs project of its own. It loads only on promptspend.com
  (with no off switch, whether or not the browser sends Global Privacy
  Control), and never on a page whose address or referrer carries an alert
  link's private key (`src/lib/analytics/ahrefs.ts`, with tests).
- **Microsoft Clarity** (2026-11-29): session recordings and heatmaps, loaded
  from `www.clarity.ms` by the site's own entry scripts. It records clicks,
  scrolls, mouse movement and the page's content as it changes, with the full
  address, referrer, device and approximate country; sets `_clck` and `_clsk`
  on promptspend.com, and Microsoft sets `CLID`, `MUID`, `ANONCHK`, `MR`,
  `SM` and `SRM_B` on clarity.ms and bing.com. It is told storage is granted
  (`consentv2`) for every visitor, the EEA, the UK and Switzerland included.
  Every text input is masked by the Clarity project's masking mode, and each
  box that can hold pasted text carries `data-clarity-mask="true"`, which
  `clarity.test.ts` holds for every textarea in `src/`. The policy admits
  `https://*.clarity.ms` and `https://c.bing.com` in `script-src`,
  `connect-src` and `img-src` (Microsoft's CSP guide), which, as with Google's
  and Ahrefs' hosts, means a script that got onto the page could post to a
  Clarity project of its own. It loads only on promptspend.com, with no off
  switch and regardless of Global Privacy Control, and never on a page whose
  address or referrer carries an alert link's private key
  (`src/lib/analytics/clarity.ts`, `src/lib/analytics/private-key.ts`), and,
  with Ahrefs, never on the calculator page opened from an alert link
  (`src/main.tsx`). The whole Receipt builder (its preview card repeats the
  imported fields) and every place the alerts panel shows the subscriber's
  email carry `data-clarity-mask="true"` too. The Clarity project
  (`zlaw6jdbfr`, "PromptSpend", on the owner's account) is set, outside this repository, to **Balanced** masking (all typed input
  masked), with `textarea` masked by element and the `alerts` query parameter
  masked, as two more guards for pasted text and the alert key.
- **Meta Pixel and LinkedIn Insight Tag** (2026-11-29): advertising tags for
  retargeting, loaded by the site's own entry scripts on promptspend.com only
  (`src/lib/analytics/ad-pixels.ts`): Meta dataset `1434431415502998` in the
  PromptSpend business portfolio, LinkedIn partner `10483892` in the PromptSpend
  ad account. PromptSpend's code sends page views and, once per sent price-alert
  sign-up, Meta `Lead` and LinkedIn conversion `30794556` (event names only):
  `autoConfig` off, no advanced matching, no other custom events (LinkedIn's tag itself also reports each
  button or link clicked, with its visible label, seen in a probe on
  2026-11-29; clicks inside text boxes and their contents were not sent);
  never on a page with an alert key or the calculator page opened from an
  alert link. Settings outside this repository, checked 2026-11-29: the Meta
  dataset has automatic advanced matching **off**, automatic events **off**
  and first-party cookies **on**; the LinkedIn Insight Tag is the plain tag,
  with no conversions defined. The policy admits `https://connect.facebook.net` and
  `https://snap.licdn.com` in `script-src`, and `https://www.facebook.com` and
  `https://px.ads.linkedin.com` and `https://px4.ads.linkedin.com` in `connect-src` and `img-src` (the hosts the
  live tags were seen to use), which, as with the other analytics hosts, means
  a script that got onto the page could post to a pixel of its own.

Some of what the privacy page says rests on settings in the Google Analytics
account rather than in this repository, so they are recorded here: event and
user data retention **14 months**, with reset on new activity **on**; Google
signals **on**; ads personalization allowed in **all regions**; granular
location and device data collection **on**; all four account data-sharing options
**on**, including "Google products and services" (Google's
controller-to-controller terms accepted by the owner on 2026-10-29); the Google tag's cookie settings left at
Google's defaults (cookies last up to two years); every Enhanced measurement
option **on**, including page changes based on browser history events, site
search and form interactions; user-provided data collection **on**, with
**automatically detected** user-provided data on (Google's tag hashes an email
address typed into the price-alert form and sends it); no User-ID (the site has
no accounts); data redaction **on** for email addresses and for the query name
`alerts` (a third guard behind `PRIVATE_ADDRESS_PARAMS`); and no Google
Ads or BigQuery link. If
any of these is changed, change the privacy page in the same breath.

What that costs: `connect-src` now admits Google Analytics' collection hosts,
so a script that got onto the page could post data to an analytics account of
its own there. The hosts are named one by one wherever Google's code names one; the only
wildcards are Google Analytics' own `*.google-analytics.com`,
`*.analytics.google.com` and `*.g.doubleclick.net`, never `*.google.com`
(which would also admit Google Forms and Docs), and
`npm run check:csp` fails on any origin it does not list. Pasted prompt text
stays in the tab: it is tokenised locally, is deliberately excluded from the
shareable URL, and is held in a bounded in-memory cache that is cleared when
the scenario is reset and discarded when the tab closes. `localStorage` holds
only interface choices: theme, accent and background, whether the welcome and
apps banners were dismissed, and any answer left by the retired Google
Analytics off/on control, which is now ignored.

If — and only if — you subscribe to price alerts, the alerts database holds:

- **Browser push:** the opaque endpoint URL the browser issued and its two
  encryption keys, plus the models you follow. Nothing that identifies a person.
  The browser also keeps that URL in a cache of its own, so that it can say which
  one is being replaced when it issues a new one.
- **Email:** your address, the models you follow, your cadence, and the date you
  subscribed. Until you confirm, a salted hash of the IP (for IPv6, of its
  `/64` network) is kept as evidence of the sign-up, never the address itself;
  confirming deletes it from your record. No name, no opens, no clicks.
  Cloudflare hosts the database and
  sends the mail; no other company receives the record.

Unsubscribing deletes the row and the follow list rather than flagging them.
Addresses that never confirm are deleted within a week.
