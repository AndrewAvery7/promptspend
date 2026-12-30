export const REPO_URL = 'https://github.com/AndrewAvery7/promptspend';

/**
 * Contact routes. Both are Cloudflare Email Routing aliases, so either can be
 * retired without touching a real inbox address.
 */
export const CONTACT_EMAIL = 'info@promptspend.com';
export const SECURITY_EMAIL = 'security@promptspend.com';

/**
 * Origin of the price-alerts API (the `worker/` project in this repository).
 *
 * Set at build time by `VITE_ALERTS_API`. Empty is a legitimate configuration
 * and the one this site ships with until the API has a domain: the alerts UI
 * detects it and says the feature is not live yet, rather than rendering a form
 * that cannot submit.
 *
 * This is also the value the Content Security Policy opens `connect-src` for —
 * see the `csp` plugin in `vite.config.ts`. Changing it here changes both, and
 * nothing else needs editing.
 */
export const ALERTS_API = (import.meta.env.VITE_ALERTS_API ?? '').replace(/\/+$/, '');

/** Where the published catalog lives, relative to the deployed base path. */
export const PRICING_URL = `${import.meta.env.BASE_URL}data/pricing.json`;

/** The sync health manifest: proof the pipeline ran, separate from its output. */
export const HEALTH_URL = `${import.meta.env.BASE_URL}data/sync-status.json`;

/**
 * The generated, crawlable pages — one per model, provider and comparison.
 *
 * They are built by `scripts/build-pages.ts` after Vite finishes, and they are
 * not part of this bundle. Linking to them from the app matters for two
 * separate reasons: a visitor who wants a permanent URL for one model has one,
 * and a crawler that arrives here can reach all ~160 of them without the
 * sitemap being the only path in.
 */
export const MODELS_INDEX_URL = `${import.meta.env.BASE_URL}models/`;
export const PROVIDERS_INDEX_URL = `${import.meta.env.BASE_URL}providers/`;
export const COMPARE_INDEX_URL = `${import.meta.env.BASE_URL}compare/`;
/** Which providers let a new account start without paying. Linked from the
 *  header, the footer, the command palette and the Compare view, because a
 *  page only the generated pages link to is a page the calculator's visitors
 *  never find. */
export const FREE_TIERS_URL = `${import.meta.env.BASE_URL}free-tiers/`;
/** The articles and the monthly price reports, listed on one page so none of
 *  them is reachable only by its own address. */
export const WRITING_INDEX_URL = `${import.meta.env.BASE_URL}writing/`;
/** The files the site publishes as data, with the license for each. */
export const DATA_PAGE_URL = `${import.meta.env.BASE_URL}data/`;
export const CHANGES_PAGE_URL = `${import.meta.env.BASE_URL}changes/`;
export const CORRECTIONS_PAGE_URL = `${import.meta.env.BASE_URL}corrections/`;
export const CHEAPEST_PAGE_URL = `${import.meta.env.BASE_URL}cheapest/`;
export const PRICE_INDEX_URL = `${import.meta.env.BASE_URL}price-index/`;
export const TOPICS_PAGE_URL = `${import.meta.env.BASE_URL}topics/`;
export const TOKEN_COUNTER_URL = `${import.meta.env.BASE_URL}token-counter/`;
export const CLAUDE_CALCULATOR_URL = `${import.meta.env.BASE_URL}claude-token-cost-calculator/`;
export const BILL_CHECK_URL = `${import.meta.env.BASE_URL}check-a-bill/`;
/** One page per way to use the catalog outside the calculator, each titled
 *  with the question it answers so search and AI answers can find it. */
export const MCP_PAGE_URL = `${import.meta.env.BASE_URL}mcp/`;
export const API_PAGE_URL = `${import.meta.env.BASE_URL}api/`;
export const ALERTS_PAGE_URL = `${import.meta.env.BASE_URL}alerts/`;
export const GITHUB_ACTION_PAGE_URL = `${import.meta.env.BASE_URL}github-action/`;

/** The help and policy pages, which the generated pages' footers already linked. */
export const SUPPORT_URL = `${import.meta.env.BASE_URL}support/`;
export const FAQ_URL = `${import.meta.env.BASE_URL}faq/`;
/** How every price is checked, and who may not pay for a place. */
export const ABOUT_PAGE_URL = `${import.meta.env.BASE_URL}about/`;
export const PRIVACY_URL = `${import.meta.env.BASE_URL}privacy/`;
export const TERMS_URL = `${import.meta.env.BASE_URL}terms/`;
export const ACCESSIBILITY_URL = `${import.meta.env.BASE_URL}accessibility/`;
export const ACCURACY_URL = `${import.meta.env.BASE_URL}accuracy/`;
export const COST_MATH_URL = `${import.meta.env.BASE_URL}cost-math/`;

/** A real multi-page entry, not one of the calculator's client-state views. */
export const RECEIPT_URL = `${import.meta.env.BASE_URL}receipt/`;

/** The public pricing API, served from the .dev developer hub. */
export const DEVELOPER_HUB_URL = 'https://promptspend.dev';

/**
 * The Sell With Boost listing, and the badge that pays for it.
 *
 * That directory approves a listing only once it can fetch a page on this
 * domain carrying a link back to theirs. The artwork is copied into `public/`
 * rather than hot-linked from their CDN, for two reasons that point the same
 * way: `img-src` was `'self' data:` on every surface here (it now also admits
 * launchnest.io, for that badge alone), so their URL would simply be blocked,
 * and a site that keeps visitors' details to itself should not hand a
 * directory the IP of every visitor. Their verifier reads the link, which is
 * unchanged. Both files are self-contained - the mark is a data URI inside the
 * SVG - so neither reaches the network.
 *
 * Two edits to their artwork: the opaque plate and its border are removed, so
 * the badge sits on the footer rather than on a white card floating in it, and
 * the empty right-hand 56px is cropped (160 wide to 104, 2026-10-29) so it sits
 * centered in the footer's badge grid. The mark, the wordmark and their colors
 * are untouched.
 */
export const SWB_URL = 'https://sellwithboost.com/startups/promptspend';
export const SWB_BADGE_LIGHT = `${import.meta.env.BASE_URL}sellwithboost-light.svg`;
export const SWB_BADGE_DARK = `${import.meta.env.BASE_URL}sellwithboost-dark.svg`;

/**
 * The Peerlist Launchpad listing (Week 41, 2026), and its badge, after the
 * Sell With Boost one. (PeerPush sat between them until 2026-11-02; it was
 * removed because that listing never went live.)
 *
 * A local copy of the "Live on Peerlist Launchpad" badge from the project's
 * Launch Dashboard, which their embed hot-links from
 * `peerlist.io/api/v1/projects/embed/...`; `img-src 'self'` would block it.
 * The version without the upvote counter, so the copy cannot go stale. Both
 * SVGs are Peerlist's own files, unedited: 245x72, the text drawn as paths and
 * the PromptSpend icon embedded as a data URI, so there are no fonts, scripts
 * or outside references. `peerlist-badge-light.svg` is the white card,
 * `peerlist-badge-dark.svg` the dark one, drawn at 136x40 to stand the same
 * 40px tall as the other badges. The link is the embed's, which carries no
 * tracking parameters.
 */
export const PEERLIST_URL = 'https://peerlist.io/andrewavery7/project/promptspend';
export const PEERLIST_BADGE_LIGHT = `${import.meta.env.BASE_URL}peerlist-badge-light.svg`;
export const PEERLIST_BADGE_DARK = `${import.meta.env.BASE_URL}peerlist-badge-dark.svg`;

/**
 * The LaunchNest listing, and its badge, after the Peerlist one.
 *
 * The one badge NOT self-hosted. LaunchNest's verifier refused a local copy
 * ("We couldn't find the badge image on that page") and only accepts its own
 * `launchnest.io/badge/promptspend.svg`, so the owner approved, on 2026-10-05,
 * letting `img-src` admit `https://launchnest.io` on every surface that shows
 * the footer, and nothing else. The image is requested with
 * `referrerpolicy="no-referrer"`, so LaunchNest learns a visitor's IP but not
 * which page they were on; their badge sets no cookies. The privacy policy
 * says so under "Network requests". Drawn at 157x40 - their 590x150 card at
 * the same 40px height as the other badges; `&theme=light` is the light card.
 *
 * LaunchNest publishes the listing only once its verifier finds this link on
 * the home page, and the verifier reads the HTML without running JavaScript.
 * So `index.html` carries a copy of this badge inside `#root`, which React
 * replaces with the real footer on mount; keep the two in step. The link must
 * not carry `nofollow`, `sponsored` or `ugc`, or the listing is refused.
 */
export const LAUNCHNEST_URL = 'https://launchnest.io/p/promptspend';
export const LAUNCHNEST_ORIGIN = 'https://launchnest.io';
export const LAUNCHNEST_BADGE_LIGHT = `${LAUNCHNEST_ORIGIN}/badge/promptspend.svg?variant=featured&theme=light`;
export const LAUNCHNEST_BADGE_DARK = `${LAUNCHNEST_ORIGIN}/badge/promptspend.svg?variant=featured`;

/**
 * The Fazier listing, and its badge, after the LaunchNest one. (Uneed sat
 * between them until 2026-11-02; its badge still read "Launching soon", and
 * dropping it let the Wellknown badge fit on the row's one line.)
 *
 * A local copy of the badge Fazier's embed hot-links from
 * `fazier.com/api/v1//public/badges/launch_badges.svg`, which `img-src` would
 * block. Both SVGs are their 103x44 "launched" artwork - `fazier-badge-light.svg`
 * for the light theme, `fazier-badge-dark.svg` the dark one - plain paths with
 * no fonts, scripts or outside references, drawn at 94x40 to stand the same
 * 40px tall as the other badges.
 *
 * Fazier's free launch needs this link on the home page, and its verifier
 * probably reads the HTML without running JavaScript, as LaunchNest's does. So
 * `index.html` carries a copy of this badge inside `#root` too; keep the two in
 * step. The link must not carry `nofollow`, `sponsored` or `ugc`.
 */
export const FAZIER_URL = 'https://fazier.com/launches/promptspend';
export const FAZIER_BADGE_LIGHT = `${import.meta.env.BASE_URL}fazier-badge-light.svg`;
export const FAZIER_BADGE_DARK = `${import.meta.env.BASE_URL}fazier-badge-dark.svg`;

/**
 * The Product Hunt listing, and its badge, after the Fazier one.
 *
 * A local copy of the "featured" badge Product Hunt's embed hot-links from
 * `api.producthunt.com/widgets/embed-image/v1/featured.svg`, which `img-src`
 * would block. Their live upvote counter is removed, so the copy cannot go
 * stale. Both SVGs are 204x54 - `producthunt-badge-light.svg` the white card
 * with red text, `producthunt-badge-dark.svg` the dark one - with no scripts
 * or outside references (the text uses the system Helvetica), drawn at 151x40
 * to stand the same 40px tall as the other badges.
 *
 * Product Hunt has no badge verifier, so unlike LaunchNest's and Fazier's this
 * one is not in `index.html`. The link drops the embed's `?embed=true&utm_...`
 * query string.
 */
export const PRODUCTHUNT_URL = 'https://www.producthunt.com/products/promptspend/launches/promptspend';
export const PRODUCTHUNT_BADGE_LIGHT = `${import.meta.env.BASE_URL}producthunt-badge-light.svg`;
export const PRODUCTHUNT_BADGE_DARK = `${import.meta.env.BASE_URL}producthunt-badge-dark.svg`;

/**
 * The PeerPush listing, and its badge, after the Product Hunt one and before
 * the mcpservers.org strip. Back since 2026-11-27, when PeerPush wrote that
 * PromptSpend was trending there; the first copy (2026-10-04 to 2026-11-02)
 * was removed because the listing had not gone live yet.
 *
 * A frozen local copy of `peerpush.com/p/promptspend/badge.png`, the owner's
 * choice on 2026-11-27 over relaying the live one: their embed hot-links it,
 * which `img-src 'self'` would block and which would hand PeerPush every
 * visitor's IP. Their PNG (460x130, small pale type) was unreadable at the
 * footer's 30px height, so `peerpush-badge.svg` redraws it on 2026-11-27 at
 * the Product Hunt card's 204x54: their fire logo cut from that PNG, their
 * purple, and "PeerPush Award - Trending Now" in larger, darker type. It is
 * a white card with its own border, so one file serves both themes.
 *
 * Their badge changes with the listing's state and this copy does not follow
 * it. If PromptSpend stops trending, edit `public/peerpush-badge.svg` to
 * match the current badge at that URL so the footer does not claim a status it no
 * longer has. PeerPush verifies the listing by finding a link back on the
 * home page, which React draws only after the page loads, so the link is
 * also in `index.html`.
 */
export const PEERPUSH_URL = 'https://peerpush.com/p/promptspend';
export const PEERPUSH_BADGE = `${import.meta.env.BASE_URL}peerpush-badge.svg`;

/**
 * The Makerora listing, and its badge, after the PeerPush one. Submitted on
 * 2026-12-06 on the free plan, which Makerora approves only once its verifier
 * finds this badge on the site; the badge also earns the listing's followed
 * (dofollow) link.
 *
 * A local copy of `themakerora.com/api/badge?product=267c44f5-...`, which
 * their embed hot-links and `img-src 'self'` would block (and which would hand
 * Makerora every visitor's IP). The SVG is their own file, unedited: a 240x64
 * light card, plain paths and gradients with no fonts, scripts or outside
 * references, drawn at 150x40 to stand the same 40px tall as the other badges.
 * They serve one version for both themes, so one file serves both here too.
 *
 * Their verifier may read the HTML without running JavaScript, as LaunchNest's
 * does, so the link is also in `index.html`. It must not carry `nofollow`,
 * `sponsored` or `ugc`. If their verifier refuses a local copy, as
 * LaunchNest's did, admitting their image origin is a privacy decision for
 * the owner, not a code fix.
 */
export const MAKERORA_URL = 'https://themakerora.com/product/promptspend';
export const MAKERORA_BADGE = `${import.meta.env.BASE_URL}makerora-badge.svg`;

/**
 * The AI-Powered (ai-powered.com) listing of the MCP server, and its badge,
 * after the Makerora one. Their bot listed the server on 2026-10-29; it was
 * claimed as "Verified by maker" on 2026-12-19 through a TXT record on
 * promptspend.com. The badge is optional there: nothing checks for it.
 *
 * Local copies of `ai-powered.com/badge/featured/promptspend.svg` (light, also
 * their default) and the same with `?theme=dark`, which their embed hot-links
 * and `img-src 'self'` would block. Their 250x54 "FEATURED ON" card, unedited
 * and without the vote counter their copied embed adds (`?votes=1`): rects and
 * text only, no scripts or outside references, drawn at 185x40 to stand the
 * same 40px tall as the other cards. The link drops the embed's
 * `?utm_source=badge`, as the listing rules ask.
 */
export const AIPOWERED_URL = 'https://ai-powered.com/mcp/promptspend';
export const AIPOWERED_BADGE_LIGHT = `${import.meta.env.BASE_URL}aipowered-badge-light.svg`;
export const AIPOWERED_BADGE_DARK = `${import.meta.env.BASE_URL}aipowered-badge-dark.svg`;

/**
 * The SiftFox listing, and its badge, after the AI-Powered one (owner request
 * 2026-12-19). SiftFox links to the site nofollow on a free listing and turns
 * that link dofollow, free, once it finds its badge on the home page; it
 * re-checks weekly, so removing the badge flips the link back. The link must
 * not be nofollow, sponsored or ugc.
 *
 * Local copies of `siftfox.com/badges/live-light.svg` and `live-dark.svg`,
 * which their embed hot-links and `img-src 'self'` would block. Their 168x56
 * "LIVE ON siftfox" card, unedited: paths, shapes and text only, no scripts or
 * outside references, drawn at 120x40 to stand 40px tall like the others.
 */
export const SIFTFOX_URL = 'https://siftfox.com/tool/promptspend';
export const SIFTFOX_BADGE_LIGHT = `${import.meta.env.BASE_URL}siftfox-badge-light.svg`;
export const SIFTFOX_BADGE_DARK = `${import.meta.env.BASE_URL}siftfox-badge-dark.svg`;

/**
 * Five more directory listings, after SiftFox's: Smol Launch, LaunchDir,
 * IndieHunt, OpenHunts and Turbo0. Their free plans verify a listing only once
 * the directory's badge links back from the home page. (IndieHunt's and some
 * other project pages return 404 until the badge is verified; that is expected.)
 *
 * Every picture is a local copy of the directory's own file, unedited, for the
 * same reason as the rest: `img-src 'self'` would block the original. Copies
 * kept: `smollaunch-featured-*.svg` (their "featured" badge, 250x60), the LaunchDir
 * card from `launchdir.com/badge/promptspend.svg?theme=light|dark` (250x54),
 * `indiehunt-badge-*.svg` (200x58), `openhunts-club.webp` ("Club Member", 486x105, one picture for both themes)
 * and `turbo0-badge-listed-*.svg` ("Listed", 481x161). Each is drawn 40px tall with the
 * width its own proportions give, the height the other badges stand at. The
 * pictures are static art, so a copy cannot go stale. The links carry no
 * `nofollow`, `sponsored` or `ugc`, which the verifiers reject. All five links
 * are also in `index.html`, for verifiers that do not run this code. Keep the
 * directories' own words ("featured", "club", "listed") in the file names:
 * Smol Launch's checker looks for its picture by name, and failed on the
 * older `smollaunch-badge-*.svg` names (2026-12-21).
 */
export const SMOLLAUNCH_URL = 'https://smollaunch.com';
export const SMOLLAUNCH_BADGE_LIGHT = `${import.meta.env.BASE_URL}smollaunch-featured-light.svg`;
export const SMOLLAUNCH_BADGE_DARK = `${import.meta.env.BASE_URL}smollaunch-featured-dark.svg`;
export const LAUNCHDIR_URL =
  'https://launchdir.com/launches/promptspend/?utm_source=badge&utm_medium=referral';
export const LAUNCHDIR_BADGE_LIGHT = `${import.meta.env.BASE_URL}launchdir-badge-light.svg`;
export const LAUNCHDIR_BADGE_DARK = `${import.meta.env.BASE_URL}launchdir-badge-dark.svg`;
export const INDIEHUNT_URL = 'https://indiehunt.io/project/promptspend';
export const INDIEHUNT_BADGE_LIGHT = `${import.meta.env.BASE_URL}indiehunt-badge-light.svg`;
export const INDIEHUNT_BADGE_DARK = `${import.meta.env.BASE_URL}indiehunt-badge-dark.svg`;
export const OPENHUNTS_URL = 'https://openhunts.com';
export const OPENHUNTS_BADGE = `${import.meta.env.BASE_URL}openhunts-club.webp`;
export const TURBO0_URL = 'https://turbo0.com/item/promptspend';
export const TURBO0_BADGE_LIGHT = `${import.meta.env.BASE_URL}turbo0-badge-listed-light.svg`;
export const TURBO0_BADGE_DARK = `${import.meta.env.BASE_URL}turbo0-badge-listed-dark.svg`;

/**
 * The Serverdex listing of the MCP server, and its badge, after the Turbo0
 * one. Claimed through GitHub on 2026-12-24 on the free plan: the listing goes
 * live under the owner's name only once Serverdex finds a followed link to
 * serverdex.io on the home page, and it re-checks every hour, so removing the
 * badge takes the listing down. The link must not carry `nofollow`,
 * `sponsored` or `ugc`, and is also in `index.html`, in case their checker
 * does not run this code.
 *
 * Local copies of `serverdex.io/brand/badge.svg` (dark) and `badge-light.svg`,
 * which their embed hot-links and `img-src 'self'` would block. Their 123x40
 * card, unedited: shapes and paths only, no scripts or outside references. The
 * link drops the embed's `?utm_source=badge`.
 */
export const SERVERDEX_URL = 'https://serverdex.io/server/io-github-andrewavery7-promptspend';
export const SERVERDEX_BADGE_LIGHT = `${import.meta.env.BASE_URL}serverdex-badge-light.svg`;
export const SERVERDEX_BADGE_DARK = `${import.meta.env.BASE_URL}serverdex-badge-dark.svg`;

/**
 * Buildlist, and its badge, after the Serverdex one. Submitted on 2026-12-28 on
 * the free plan, which publishes the listing once Buildlist finds a link to
 * buildlist.io on the page it is given (the home page), so removing the badge
 * risks the listing. The link goes to their home page because that is what
 * their embed code uses. It is also in `index.html`, in case their checker does
 * not run this code.
 *
 * Local, unedited copies of `buildlist.io/badge.svg` and `badge-dark.svg`,
 * which their embed hot-links and `img-src 'self'` would block. Their names are
 * for the page, not the card: the light-page one is a dark card and the
 * dark-page one is white. 116x58 artwork shown at 80x40; the logo is a PNG
 * inside the file, with no scripts or outside references.
 */
export const BUILDLIST_URL = 'https://buildlist.io';
export const BUILDLIST_BADGE_LIGHT = `${import.meta.env.BASE_URL}buildlist-badge-light.svg`;
export const BUILDLIST_BADGE_DARK = `${import.meta.env.BASE_URL}buildlist-badge-dark.svg`;

/**
 * The Evershipped listing, and its badge, after the Buildlist one (owner
 * request 2026-12-30). Evershipped links to the site nofollow on the free plan
 * and turns that link dofollow while it finds this badge on the home page. It
 * looks every few hours, so removing the badge flips the link back. The link is
 * kept exactly as their embed gives it, and must not be nofollow, sponsored or
 * ugc. It is also in `index.html`, in case their checker does not run this code.
 *
 * Local copies of `evershipped.com/badge/<product>.svg?variant=compact`, which
 * their embed hot-links and `img-src 'self'` would block. Their live file for
 * PromptSpend adds "Shipped 4w ago", which a copy would freeze and make untrue,
 * so these are their card with its standing line, "Momentum ranking for SaaS".
 * 228x48 artwork shown at 190x40: no scripts or outside references.
 */
export const EVERSHIPPED_URL =
  'https://evershipped.com/p/promptspend?utm_source=evershipped_badge&utm_medium=badge&utm_campaign=light&utm_content=compact';
export const EVERSHIPPED_BADGE_LIGHT = `${import.meta.env.BASE_URL}evershipped-badge-light.svg`;
export const EVERSHIPPED_BADGE_DARK = `${import.meta.env.BASE_URL}evershipped-badge-dark.svg`;

/**
 * The mcpservers.org listing of the MCP server, and its badge, after the
 * Product Hunt one.
 *
 * A local copy of the badge their approval email hot-links from
 * `mcpservers.org/badge.svg`, which `img-src` would block. Their file,
 * unedited: a 163x20 shields-style strip (slate and blue, white Verdana text),
 * no scripts or outside references, so one file serves both themes. It is a
 * strip rather than a card, so it is drawn 28px tall (228x28) instead of the
 * cards' 40px - at 40px it would be the widest thing in the row. mcpservers.org
 * has no badge verifier, so it is not in `index.html`.
 */
export const MCPSERVERS_URL = 'https://mcpservers.org/servers/andrewavery7/promptspend';
export const MCPSERVERS_BADGE = `${import.meta.env.BASE_URL}mcpservers-badge.svg`;

/**
 * The MCP Market (mcp.market) safety report on the MCP server, and its badge,
 * after the mcpservers.org one.
 *
 * MCP Market scans every server in the official MCP registry and grades it;
 * on 2026-11-28 it graded PromptSpend A (93/100). Its email hot-links
 * `mcp.market/badge/andrewavery7-promptspend.svg`, which `img-src` would
 * block and which would hand MCP Market every visitor's IP, so this is a
 * local copy of that file, unedited: a 130x20 shields-style strip (grey and
 * green, white Verdana text) reading "mcp.market | grade A", no scripts or
 * outside references, so one file serves both themes. Drawn like
 * mcpservers.org's, 28px tall (182x28).
 *
 * Their badge follows each new scan and this copy does not. If the grade on
 * the report page changes, replace `public/mcpmarket-badge.svg` with the
 * current file from that URL so the footer does not claim a grade it no
 * longer has. No badge verifier, so it is not in `index.html`.
 */
export const MCPMARKET_URL = 'https://mcp.market/server/andrewavery7-promptspend';
export const MCPMARKET_BADGE = `${import.meta.env.BASE_URL}mcpmarket-badge.svg`;

/**
 * The Wellknown record of the MCP server, and its badge, last in the row.
 *
 * Wellknown (wellknown.network) is an index of MCP servers that calls each
 * one on a schedule; the owner claimed this record on 2026-11-02.
 *
 * The second badge NOT self-hosted. Its point is the live status it draws
 * ("live · 100% 30d"), which a copy would freeze, so the owner approved, on
 * 2026-11-02, letting `img-src` admit `https://wellknown.network` on every
 * surface that shows the footer, exactly as for LaunchNest: requested with
 * `referrerpolicy="no-referrer"`, so Wellknown learns a visitor's IP but not
 * which page they were on. The privacy policy says so under "Network
 * requests". If the MCP server stops answering, this badge says so on every
 * page. A 196x20 shields-style strip, drawn like mcpservers.org's, 28px tall
 * (274x28). No badge verifier, so it is not in `index.html`.
 */
export const WELLKNOWN_URL = 'https://wellknown.network/agents/promptspend-mcp';
export const WELLKNOWN_ORIGIN = 'https://wellknown.network';
export const WELLKNOWN_BADGE = `${WELLKNOWN_ORIGIN}/agents/promptspend-mcp/badge.svg`;

/**
 * The mcptry status badge for the MCP server, after the Wellknown one.
 *
 * mcptry.com calls the server and scores it. Like Wellknown's, the badge is
 * live, so a copy would freeze it. Unlike the two before it, visitors do NOT
 * contact the other company: the developer hub (promptspend.dev, same operator)
 * fetches the badge and re-serves it (`api/src/mcptry.ts`, reused for five
 * minutes), so mcptry never sees a visitor's address. `img-src` therefore
 * admits our own `https://promptspend.dev`, not mcptry.com. If mcptry or the
 * relay is down the badge reads "unavailable" in grey. 126x20, drawn flat.
 */
export const MCPTRY_URL = 'https://mcptry.com/servers/io.github.AndrewAvery7/promptspend';
export const MCPTRY_BADGE = `${DEVELOPER_HUB_URL}/status/mcptry.svg`;

/**
 * Install routes for the two things that are not this website.
 *
 * Defined in `@/lib/links` and re-exported here so components keep importing
 * from one place. They are not declared in this file because `llms.txt` needs
 * them too, and its generator runs under plain Node where the `import.meta.env`
 * reads above would throw.
 */
export {
  AGENT_SKILL_URL,
  APP_STORE_URL,
  GITHUB_ACTION_URL,
  GOOGLE_PLAY_URL,
  MCP_HOSTED_URL,
  MCP_INSTALL_COMMAND,
  MCP_PACKAGE_URL,
  OPEN_VSX_URL,
  VSCODE_INSTALL_COMMAND,
  VSCODE_MARKETPLACE_URL,
} from '@/lib/links';

/** The permanent page for both apps, under whatever base path this build uses. */
export const APP_PAGE_URL = `${import.meta.env.BASE_URL}app/`;

/** Store artwork and QR codes, served from `public/store/`. */
export const APP_STORE_BADGE = `${import.meta.env.BASE_URL}store/app-store-badge.svg`;
export const GOOGLE_PLAY_BADGE = `${import.meta.env.BASE_URL}store/google-play-badge.png`;
export const QR_IOS = `${import.meta.env.BASE_URL}store/qr-ios.svg`;
export const QR_ANDROID = `${import.meta.env.BASE_URL}store/qr-android.svg`;

/** Required wherever the Android robot is shown (Google's CC BY 3.0 terms). */
export const ANDROID_ROBOT_CREDIT =
  'The Android robot is reproduced or modified from work created and shared by Google and used according to terms described in the Creative Commons 3.0 Attribution License.';

/**
 * What these numbers cover, stated once and reused wherever the boundary
 * matters. Being specific about the edge of the model is the difference
 * between an estimate and a guess wearing an estimate's clothes.
 */
export const PRICING_SCOPE =
  'Standard-tier, global-endpoint list prices in USD. Regional/data-residency premiums, fast and priority tiers, server-side tool fees and negotiated discounts are not included.';

/** The same, for an estimate that prices some tool calls. */
export const PRICING_SCOPE_WITH_TOOLS = PRICING_SCOPE.replace('server-side tool fees', 'other tool fees');
