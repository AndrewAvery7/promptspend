import { useEffect, useRef } from 'react';
import type { Catalog } from '@/lib/pricing/catalog';
import { wireTicker } from '@/lib/ticker-pause';
import { Rate, useAsOf } from './PromoRate';
import { effectivePricing } from '@/lib/engine/cost';
import { isSpecialized } from '@/lib/pricing/specialty';

/**
 * The freshness strip. Everything on it is derived from the live catalog, so it
 * cannot drift away from the data underneath.
 */
export function Ticker({ catalog, asOf: fixedAsOf }: { catalog: Catalog; asOf?: Date }) {
  const now = useAsOf();
  // The build gives the date it is building for, so two builds of the same
  // commit draw the same tape; the browser leaves it out and gets now.
  const asOf = fixedAsOf ?? now;
  const items = buildItems(catalog, asOf);
  const lane = [...items, ...items];
  const strip = useRef<HTMLElement>(null);
  useEffect(() => wireTicker(strip.current), []);

  return (
    <section className="ticker" aria-label="Recent pricing highlights" ref={strip}>
      <div className="ticker__track">
        <div className="ticker__lane">
          {lane.map((item, index) => (
            <span className="ticker__item" key={`${item.key}-${index}`} aria-hidden={index >= items.length}>
              {item.node}
            </span>
          ))}
        </div>
      </div>
      {/* Shown and named by `wireTicker`, on this page and on the pre-built ones. */}
      <button type="button" className="ticker__pause" aria-label="Pause the price ticker" hidden>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path className="ticker__bars" d="M5 3.5v9M11 3.5v9" />
          <path className="ticker__play" d="M5 3l8 5-8 5z" />
        </svg>
      </button>
    </section>
  );
}

function buildItems(catalog: Catalog, asOf: Date): { key: string; node: React.ReactNode }[] {
  const items: { key: string; node: React.ReactNode }[] = [];
  const spread = catalog.rateSpread(asOf);

  const cheapestInput = [...catalog.selectableModels]
    // General-purpose models only: a specialized model is not a choice this ranks.
    .filter((m) => m.pricing.input > 0 && !isSpecialized(m))
    // By the price in force, which is the one printed: "today" has to mean it.
    .sort((a, b) => effectivePricing(a.pricing, asOf).input - effectivePricing(b.pricing, asOf).input)[0];

  if (cheapestInput) {
    items.push({
      key: 'cheapest',
      node: (
        <>
          CHEAPEST INPUT TODAY{' '}
          <span className="ticker__dim">
            {cheapestInput.displayName} <Rate model={cheapestInput} field="input" asOf={asOf} suffix="/M" />
          </span>
        </>
      ),
    });
  }

  if (spread) {
    items.push({
      key: 'spread',
      node: (
        <>
          <span className="ticker__chg">BLENDED PRICE SPREAD</span>{' '}
          <span className="ticker__dim">
            {Math.round(spread.multiple)}× ({spread.cheapest.displayName} → {spread.priciest.displayName})
          </span>
        </>
      ),
    });
  }

  const newest = [...catalog.selectableModels]
    .filter((m) => m.releaseDate)
    .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
    .slice(0, 2);
  for (const model of newest) {
    items.push({
      key: `new-${model.id}`,
      node: (
        <>
          <span className="ticker__up">▲ TRACKED</span> {model.displayName}{' '}
          <span className="ticker__dim">
            <Rate model={model} field="input" asOf={asOf} />/<Rate model={model} field="output" asOf={asOf} />{' '}
            per 1M
          </span>
        </>
      ),
    });
  }

  const flagged = catalog.models.filter((m) => m.provenance.needsReview).length;
  if (flagged > 0) {
    items.push({
      key: 'flagged',
      node: (
        <>
          <span className="ticker__chg">Δ {flagged} FLAGGED</span>{' '}
          <span className="ticker__dim">sources disagree — see Data &amp; Alerts</span>
        </>
      ),
    });
  }

  items.push({
    key: 'coverage',
    node: (
      <>
        {catalog.primaryModels.length} MODELS · {catalog.providers.length} PROVIDERS{' '}
        <span className="ticker__dim">re-checked every morning by a GitHub Action</span>
      </>
    ),
  });

  // Push and email are planned, not shipped. Advertising them here and marking
  // them "planned" on the page they link to is a contradiction the ticker loses.
  items.push({
    key: 'alerts',
    node: (
      <>
        FOLLOW PRICE CHANGES <span className="ticker__dim">commit feed → Data &amp; Alerts</span>
      </>
    ),
  });

  return items;
}
