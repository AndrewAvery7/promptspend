import type { Catalog } from '@/lib/pricing/catalog';
import { EstimateHero } from './EstimateHero';
import { HomeBelow } from './HomeBelow';
import { HomeGuides } from './HomeGuides';
import { Header } from './Header';
import { SkipLink } from './SkipLink';
import { Ticker } from './Ticker';
import type { NewestModel } from '@/lib/seo/newest-models';

/**
 * The top of the homepage as the build draws it: the price tape, the header
 * and the estimator's hero, exactly as the app's first full render places them.
 * The calculator itself needs the app, so its place is held by two empty panels
 * a screen tall. The blocks the app draws under it (`HomeBelow`, `HomeGuides`)
 * follow, so their words are in the page before any script runs without flashing
 * up in the first screen.
 *
 * Why (Page speed, November 2026): the homepage is drawn by script, so on
 * Google's phone test its headline waited for the app's code and the price
 * list, 2.7-3.0 s against a 2.5 s budget, while every pre-built page painted at
 * 0.9 s. `scripts/build-chrome-data.ts` renders this to HTML, `vite.config.ts`
 * writes it into index.html's #root, where it stays untouched while the app
 * loads beside it (src/lib/static-shell.ts), so the headline paints with the
 * page and nothing moves when the app takes over: the same components draw both.
 *
 * Every handler is inert: until the app has loaded, the controls are pictures
 * of themselves, as they are on the pre-built pages before their script runs.
 * The appearance is the default one (light, cobalt, cool), like those pages.
 */
export function HomeShell({
  base,
  catalog,
  asOf,
  newest,
}: {
  base: string;
  catalog: Catalog;
  asOf: Date;
  newest: readonly NewestModel[] | null;
}) {
  const none = () => undefined;
  return (
    <>
      <SkipLink to="main">Skip to content</SkipLink>
      <Ticker catalog={catalog} asOf={asOf} />
      <Header
        base={base}
        view="estimate"
        onView={none}
        pricesChangedOn={catalog.pricesLastChanged()}
        sourcesCheckedOn={catalog.sourcesLastChecked()}
        degraded={catalog.health?.outcome === 'degraded'}
        tourActive={false}
        tourPulse={false}
        onTour={none}
        onCommandPalette={none}
        theme="light"
        accent="cobalt"
        canvas="cool"
        onTheme={none}
        onAccent={none}
        onCanvas={none}
      />
      <main className="main" id="main" tabIndex={-1}>
        <section aria-labelledby="estimate-heading">
          <EstimateHero base={base} catalog={catalog} asOf={asOf} />
          {/* The hero's links point at #panel-models, so they work here too. */}
          <div className="workspace workspace--waiting">
            <div className="panel" id="panel-models">
              <div className="panel__head">
                <p className="panel__title">1 · Models</p>
              </div>
              <p className="panel__body">Loading today&apos;s prices…</p>
            </div>
            <div className="panel">
              <div className="panel__head">
                <p className="panel__title">Monthly cost</p>
              </div>
            </div>
          </div>
          <HomeBelow base={base} catalog={catalog} onOpenData={none} />
        </section>
        <HomeGuides base={base} newest={newest} />
      </main>
    </>
  );
}
