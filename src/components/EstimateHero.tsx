import type { Catalog } from '@/lib/pricing/catalog';
import { HomeExample } from './HomeExample';
import { jumpTo } from './jumpTo';

/**
 * The top of the estimator: headline, the two calls to action, the facts in one
 * line, and a worked example with real bills.
 *
 * Its own component so the build can draw it into the homepage's HTML
 * (scripts/build-chrome-data.ts, `HomeShell`), and the page shows it before any
 * script has run: on a phone the headline used to wait for the app's code and
 * the price list, about 3 s on Google's phone test. The app shows the same
 * markup while it loads and then this component, so nothing moves. That is why
 * it takes `base` as a prop rather than importing `@/config`, which reads
 * `import.meta.env` and cannot be loaded by the build script.
 */
export function EstimateHero({
  base,
  catalog,
  asOf,
}: {
  /** The site's base path with its trailing slash (`/` on promptspend.com). */
  base: string;
  catalog: Catalog;
  /** The date the example's prices are in force on. */
  asOf: Date;
}) {
  const models = catalog.primaryModels.length;
  const vendorPct = models > 0 ? Math.round((catalog.vendorVerifiedCount() / models) * 100) : 0;
  return (
    <>
      {/* The three things PromptSpend prices, above the hero so a visitor
          looking for image or video prices sees at once that they live here too.
          Not on a phone, where the header's Text, Images and Video pills are
          directly above and say the same thing. */}
      <nav className="section-cards" aria-label="What PromptSpend prices">
        <a className="section-card" href={base} aria-current="page">
          <strong>Text</strong>
          <span>Cost per token</span>
        </a>
        <a className="section-card" href={`${base}images/`}>
          <strong>Images</strong>
          <span>Cost per image</span>
        </a>
        <a className="section-card" href={`${base}video/`}>
          <strong>Video</strong>
          <span>Cost per second</span>
        </a>
      </nav>
      <div className="hero">
        <div className="hero__copy">
          {/* The eyebrow is inside the heading so the h1 names what the page is
              in the words people search for (2026-12-24); the headline keeps
              Andrew's words. */}
          <h1 className="headline" id="estimate-heading" tabIndex={-1}>
            <span className="eyebrow headline__eyebrow">AI token cost calculator</span> Know your AI API bill{' '}
            <em className="headline__lean">before</em> you ship to production.
          </h1>
          <p className="subhead hero__subhead">
            Pick up to four models, describe your traffic or paste your real prompt, and see each monthly bill
            side by side. Prices are re-checked every morning.
          </p>
          {/* One filled button, and it is the estimate. The second prices a chat
                somebody has already had, a different product, so it is outlined.

                Anchors, so they work before the script has run or if it fails;
                the click handler takes over to move focus as well as the scroll,
                and to skip the smooth scroll for reduced motion. */}
          <p className="hero__cta">
            <a
              className="button button--primary hero__estimate-cta"
              href="#panel-models"
              onClick={(event) => {
                if (jumpTo('models-title')) event.preventDefault();
              }}
            >
              Estimate my cost
            </a>
            <a className="button hero__receipt-cta" href={`${base}receipt/`}>
              Price an AI chat you&apos;ve already had
            </a>
          </p>
          {/* A step larger than the page's small print and a step quieter than
                the subhead (owner, 2026-12-29). Every figure is the catalog's;
                the full account of each is in `Provenance`, below the calculator. */}
          <p className="hero__facts">
            {/* The dots between them are drawn by the stylesheet, which leaves
                none hanging at the end of a line. */}
            <span className="hero__facts-row">
              <span>{models} models</span> <span>{catalog.providers.length} providers</span>{' '}
              <span>{vendorPct}% read from the vendor&apos;s own page</span> <span>No accounts or ads</span>
            </span>
          </p>
          <p className="subhead hero__free-tiers">
            {/* Andrew's wording, 2026-11-11: the question stays plain text and only
                  the answer is the link to the free-tier comparison. */}
            Which AI models should you try first?{' '}
            <a href={`${base}free-tiers/`}>See which LLMs have a free tier</a>.
          </p>
        </div>
        <HomeExample catalog={catalog} asOf={asOf} />
      </div>
    </>
  );
}
