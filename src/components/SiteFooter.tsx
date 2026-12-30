import {
  ABOUT_PAGE_URL,
  AIPOWERED_BADGE_DARK,
  AIPOWERED_BADGE_LIGHT,
  AIPOWERED_URL,
  ANDROID_ROBOT_CREDIT,
  APP_PAGE_URL,
  COMPARE_INDEX_URL,
  FREE_TIERS_URL,
  CONTACT_EMAIL,
  CHANGES_PAGE_URL,
  CHEAPEST_PAGE_URL,
  PRICE_INDEX_URL,
  CORRECTIONS_PAGE_URL,
  TOPICS_PAGE_URL,
  BILL_CHECK_URL,
  CLAUDE_CALCULATOR_URL,
  TOKEN_COUNTER_URL,
  MCP_PAGE_URL,
  API_PAGE_URL,
  ALERTS_PAGE_URL,
  GITHUB_ACTION_PAGE_URL,
  DATA_PAGE_URL,
  FAZIER_BADGE_DARK,
  FAZIER_BADGE_LIGHT,
  FAZIER_URL,
  LAUNCHNEST_BADGE_DARK,
  LAUNCHNEST_BADGE_LIGHT,
  LAUNCHNEST_URL,
  MCPMARKET_BADGE,
  MCPMARKET_URL,
  MCPSERVERS_BADGE,
  MCPSERVERS_URL,
  MODELS_INDEX_URL,
  ACCESSIBILITY_URL,
  ACCURACY_URL,
  COST_MATH_URL,
  PRIVACY_URL,
  TERMS_URL,
  OPEN_VSX_URL,
  PEERPUSH_BADGE,
  PEERPUSH_URL,
  MAKERORA_BADGE,
  MAKERORA_URL,
  PEERLIST_BADGE_DARK,
  PEERLIST_BADGE_LIGHT,
  PEERLIST_URL,
  PRODUCTHUNT_BADGE_DARK,
  PRODUCTHUNT_BADGE_LIGHT,
  PRODUCTHUNT_URL,
  PROVIDERS_INDEX_URL,
  REPO_URL,
  SIFTFOX_BADGE_DARK,
  SIFTFOX_BADGE_LIGHT,
  SIFTFOX_URL,
  SMOLLAUNCH_BADGE_DARK,
  SMOLLAUNCH_BADGE_LIGHT,
  SMOLLAUNCH_URL,
  LAUNCHDIR_BADGE_DARK,
  LAUNCHDIR_BADGE_LIGHT,
  LAUNCHDIR_URL,
  INDIEHUNT_BADGE_DARK,
  INDIEHUNT_BADGE_LIGHT,
  INDIEHUNT_URL,
  OPENHUNTS_BADGE,
  OPENHUNTS_URL,
  TURBO0_BADGE_DARK,
  TURBO0_BADGE_LIGHT,
  TURBO0_URL,
  SERVERDEX_BADGE_DARK,
  SERVERDEX_BADGE_LIGHT,
  SERVERDEX_URL,
  BUILDLIST_BADGE_DARK,
  BUILDLIST_BADGE_LIGHT,
  BUILDLIST_URL,
  EVERSHIPPED_BADGE_DARK,
  EVERSHIPPED_BADGE_LIGHT,
  EVERSHIPPED_URL,
  SWB_BADGE_DARK,
  SWB_BADGE_LIGHT,
  SUPPORT_URL,
  FAQ_URL,
  SWB_URL,
  MCPTRY_BADGE,
  MCPTRY_URL,
  VSCODE_MARKETPLACE_URL,
  WELLKNOWN_BADGE,
  WELLKNOWN_URL,
  WRITING_INDEX_URL,
} from '@/config';
import { LINKEDIN_URL, NAV_LABELS } from '@/lib/links';
import { StoreBadges, StoreQrCodes } from '@/components/StoreBadges';
import { formatDay } from '@/lib/engine/format';
import type { Catalog } from '@/lib/pricing/catalog';
import type { Theme } from '@/state/useAppearance';

/**
 * One footer for every screen the site renders in a browser.
 *
 * The Receipt page used to carry a short footer of its own - a single line and
 * two links - which made it read as a separate product from the page before it.
 * Both entry points now render this, so a link added here appears on both and
 * cannot be forgotten on one.
 *
 * Top to bottom: the apps band, the links in four headed columns beside the
 * name, one labeled row of directory badges, and a quiet last line with the
 * license and the catalog's counts. The generated pages (`layout` in
 * `seo/render.ts`) draw the same thing in the same order;
 * `SiteChrome.test.tsx` fails if the two drift.
 *
 * `catalog` is nullable because the Receipt page renders while its catalog is
 * still loading. The counts are the only part that needs it, so the rest of
 * the footer is there from the first paint rather than popping in late.
 */
export function SiteFooter({ catalog, theme }: { catalog: Catalog | null; theme: Theme }) {
  const external = { target: '_blank', rel: 'noreferrer noopener' } as const;
  const checked = catalog?.sourcesLastChecked();
  const changed = catalog?.pricesLastChanged();
  return (
    <footer className="footer">
      <div className="footer__inner">
        {/* The apps, on every page, in one slim row: the pitch, the store
            badges and, on a computer, the QR codes. The launch banner can be
            dismissed; this cannot. The robot's credit travels with its code. */}
        <section className="footer__apps" aria-labelledby="footer-apps-title">
          <div className="footer__apps-text">
            <p className="footer__apps-title" id="footer-apps-title">
              PromptSpend on iPhone and Android
            </p>
            <p className="footer__apps-sub">
              The same catalog, sources and dates, built for a phone. Free, no account, no ads.
            </p>
          </div>
          <StoreBadges />
          <StoreQrCodes credit={false} />
          <p className="footer__apps-credit">{ANDROID_ROBOT_CREDIT}</p>
        </section>
        <div className="footer__cols">
          <div className="footer__brand">
            <p className="footer__brand-name">PromptSpend</p>
            <p>LLM API prices that show their work. Open source, no accounts, no ads.</p>
            <a className="footer__gh" href={REPO_URL}>
              Star it on GitHub
            </a>
            <a className="footer__gh" href={LINKEDIN_URL}>
              Follow on LinkedIn
            </a>
          </div>
          <nav className="footer__col" aria-labelledby="footer-col-prices">
            <h2 id="footer-col-prices">Prices</h2>
            <ul>
              <li>
                <a href={MODELS_INDEX_URL}>All model prices</a>
              </li>
              <li>
                <a href={PROVIDERS_INDEX_URL}>By provider</a>
              </li>
              <li>
                <a href={CHEAPEST_PAGE_URL}>Cheapest by job</a>
              </li>
              <li>
                <a href={PRICE_INDEX_URL}>Price index</a>
              </li>
              <li>
                <a href={FREE_TIERS_URL}>{NAV_LABELS.freeTiers}</a>
              </li>
              <li>
                <a href={CHANGES_PAGE_URL}>Changes and new models</a>
              </li>
              <li>
                <a href={CORRECTIONS_PAGE_URL}>Corrections</a>
              </li>
              <li>
                <a href={TOPICS_PAGE_URL}>Topic map</a>
              </li>
            </ul>
          </nav>
          <nav className="footer__col" aria-labelledby="footer-col-tools">
            <h2 id="footer-col-tools">Tools</h2>
            <ul>
              <li>
                <a href={COMPARE_INDEX_URL}>Comparisons</a>
              </li>
              <li>
                <a href={TOKEN_COUNTER_URL}>Token counter</a>
              </li>
              <li>
                <a href={CLAUDE_CALCULATOR_URL}>Claude cost calculator</a>
              </li>
              <li>
                <a href={BILL_CHECK_URL}>Check a bill</a>
              </li>
              <li>
                <a href={API_PAGE_URL}>Pricing API</a>
              </li>
              <li>
                <a href={DATA_PAGE_URL}>Open data</a>
              </li>
            </ul>
          </nav>
          {/* The places this catalog answers that are not a web page. The
              footer is on every view, so it is where somebody who never opens
              Data & Alerts finds out they exist. */}
          <nav className="footer__col" aria-labelledby="footer-col-elsewhere">
            <h2 id="footer-col-elsewhere">Use it elsewhere</h2>
            <ul>
              <li>
                <a href={APP_PAGE_URL}>iPhone &amp; Android apps</a>
              </li>
              <li>
                <a href={MCP_PAGE_URL}>MCP server</a>
              </li>
              <li>
                <a href={ALERTS_PAGE_URL}>Price alerts</a>
              </li>
              <li>
                <a href={GITHUB_ACTION_PAGE_URL}>GitHub Action</a>
              </li>
              <li>
                <a href={VSCODE_MARKETPLACE_URL} {...external}>
                  VS Code extension
                </a>
              </li>
              <li>
                <a href={OPEN_VSX_URL} {...external}>
                  Open VSX
                </a>
              </li>
            </ul>
          </nav>
          <nav className="footer__col" aria-labelledby="footer-col-about">
            <h2 id="footer-col-about">About</h2>
            <ul>
              <li>
                <a href={ABOUT_PAGE_URL}>How we check prices</a>
              </li>
              <li>
                <a href={ACCURACY_URL}>How accurate they are</a>
              </li>
              <li>
                <a href={COST_MATH_URL}>Test our cost math</a>
              </li>
              <li>
                <a href={WRITING_INDEX_URL}>{NAV_LABELS.articles}</a>
              </li>
              <li>
                <a href={FAQ_URL}>Questions (FAQ)</a>
              </li>
              <li>
                <a href={SUPPORT_URL}>Support</a>
              </li>
              <li>
                <a href={PRIVACY_URL}>Privacy</a>
              </li>
              <li>
                <a href={ACCESSIBILITY_URL}>Accessibility</a>
              </li>
              <li>
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
              </li>
            </ul>
          </nav>
        </div>
        {/* The directory listings' price: a link back, on a page they can
            fetch. One labeled row at one height, a two-column grid on a phone.
            The artwork is served from here, not from theirs - see
            `SWB_BADGE_LIGHT` in `@/config` for why. LaunchNest's and Fazier's
            links are also in `index.html`, for verifiers that do not run this
            code. */}
        <div className="footer__badge">
          <span className="footer__listed">Listed on</span>
          <a href={SWB_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? SWB_BADGE_DARK : SWB_BADGE_LIGHT}
              alt="Listed on Sell With boost"
              width={104}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={PEERLIST_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? PEERLIST_BADGE_DARK : PEERLIST_BADGE_LIGHT}
              alt="PromptSpend on Peerlist"
              width={136}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={LAUNCHNEST_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? LAUNCHNEST_BADGE_DARK : LAUNCHNEST_BADGE_LIGHT}
              alt="PromptSpend on LaunchNest"
              width={157}
              height={40}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
            />
          </a>
          <a href={FAZIER_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? FAZIER_BADGE_DARK : FAZIER_BADGE_LIGHT}
              alt="PromptSpend on Fazier"
              width={94}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={PRODUCTHUNT_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? PRODUCTHUNT_BADGE_DARK : PRODUCTHUNT_BADGE_LIGHT}
              alt="PromptSpend on Product Hunt"
              width={151}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={PEERPUSH_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={PEERPUSH_BADGE}
              alt="PromptSpend on PeerPush"
              width={151}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={MAKERORA_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={MAKERORA_BADGE}
              alt="Listed on Makerora"
              width={150}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={AIPOWERED_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? AIPOWERED_BADGE_DARK : AIPOWERED_BADGE_LIGHT}
              alt="PromptSpend on AI-Powered"
              width={185}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={SIFTFOX_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? SIFTFOX_BADGE_DARK : SIFTFOX_BADGE_LIGHT}
              alt="Live on SiftFox"
              width={120}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={SMOLLAUNCH_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? SMOLLAUNCH_BADGE_DARK : SMOLLAUNCH_BADGE_LIGHT}
              alt="PromptSpend — Featured on Smol Launch"
              width={167}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={LAUNCHDIR_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? LAUNCHDIR_BADGE_DARK : LAUNCHDIR_BADGE_LIGHT}
              alt="PromptSpend — Featured on LaunchDir"
              width={185}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={INDIEHUNT_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? INDIEHUNT_BADGE_DARK : INDIEHUNT_BADGE_LIGHT}
              alt="Featured on IndieHunt"
              width={138}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={OPENHUNTS_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={OPENHUNTS_BADGE}
              alt="OpenHunts Club Member"
              width={185}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={TURBO0_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? TURBO0_BADGE_DARK : TURBO0_BADGE_LIGHT}
              alt="Listed on Turbo0"
              width={120}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={SERVERDEX_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? SERVERDEX_BADGE_DARK : SERVERDEX_BADGE_LIGHT}
              alt="PromptSpend — listed on Serverdex"
              width={123}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={BUILDLIST_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? BUILDLIST_BADGE_DARK : BUILDLIST_BADGE_LIGHT}
              alt="Featured on Buildlist"
              width={80}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={EVERSHIPPED_URL} target="_blank" rel="noopener noreferrer">
            <img
              src={theme === 'dark' ? EVERSHIPPED_BADGE_DARK : EVERSHIPPED_BADGE_LIGHT}
              alt="PromptSpend on Evershipped"
              width={190}
              height={40}
              loading="lazy"
              decoding="async"
            />
          </a>
          <span className="footer__badge-break" aria-hidden="true" />
          <a href={MCPSERVERS_URL} target="_blank" rel="noopener noreferrer">
            <img
              className="footer__badge-strip"
              src={MCPSERVERS_BADGE}
              alt="PromptSpend listed on mcpservers.org"
              width={228}
              height={28}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={MCPMARKET_URL} target="_blank" rel="noopener noreferrer">
            <img
              className="footer__badge-strip"
              src={MCPMARKET_BADGE}
              alt="PromptSpend graded A on MCP Market"
              width={182}
              height={28}
              loading="lazy"
              decoding="async"
            />
          </a>
          <a href={WELLKNOWN_URL} target="_blank" rel="noopener noreferrer">
            <img
              className="footer__badge-strip"
              src={WELLKNOWN_BADGE}
              alt="PromptSpend MCP server status on Wellknown"
              width={274}
              height={28}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
            />
          </a>
          <a href={MCPTRY_URL} target="_blank" rel="noopener noreferrer">
            <img
              className="footer__badge-strip"
              src={MCPTRY_BADGE}
              alt="PromptSpend MCP server status on mcptry"
              width={126}
              height={20}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
            />
          </a>
        </div>
        <div className="footer__legal">
          <span>
            © 2026 Crestwood Holdings Management LLC · <a href={TERMS_URL}>Terms</a> ·{' '}
            <a href={PRIVACY_URL}>Privacy</a> · open source under the MIT license · no accounts, no ads
          </span>
          {catalog && (
            <span className="footer__stats">
              {catalog.primaryModels.length} models
              {checked ? ` · prices checked ${formatDay(checked)}` : ''}
              {changed
                ? ` · last changed ${formatDay(changed)}`
                : ' · no change recorded since tracking began'}
            </span>
          )}
        </div>
      </div>
    </footer>
  );
}
