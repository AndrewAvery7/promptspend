/**
 * The home page's way into the pages that answer one question each.
 *
 * The site's most visited page linked to them only from its footer, and on
 * 2026-12-24 Google had never fetched the free-API comparison although it had
 * been live since October 6. These are ordinary links in the page's own content.
 *
 * Drawn in two places: below the estimator by the app, and below the hero in
 * the HTML the build writes (`HomeShell`), so the links are in the page before
 * any script runs. It takes `base` as a prop for the same reason `EstimateHero`
 * does.
 */
export function HomeGuides({ base }: { base: string }) {
  return (
    <section className="home-guides" aria-labelledby="home-guides-title">
      <h2 className="home-guides__title" id="home-guides-title">
        Free tools and price lists
      </h2>
      <ul className="home-guides__grid" role="list">
        {GUIDES.map((guide) => (
          <li key={guide.path}>
            <a href={`${base}${guide.path}`}>{guide.label}</a>
            <span>{guide.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const GUIDES: readonly { path: string; label: string; detail: string }[] = [
  {
    path: 'token-counter/',
    label: 'AI token counter',
    detail: 'Paste text to count its tokens on any model.',
  },
  {
    path: 'claude-token-cost-calculator/',
    label: 'Claude token cost calculator',
    detail: 'One Claude request, with caching and batch.',
  },
  {
    path: 'free-tiers/',
    label: 'Free LLM API comparison',
    detail: 'Who has one, the limits, and whether you need a card.',
  },
  {
    path: 'models/',
    label: 'LLM API pricing, every model',
    detail: 'The whole catalog in one table, cheapest first.',
  },
];
