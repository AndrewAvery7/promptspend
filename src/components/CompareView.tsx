import { PRIVATE_BOX } from '@/lib/analytics/private-box';
import { startTransition, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { checkedPhrase, isVendorChecked } from '@/lib/pricing/provenance';
import { Catalog } from '@/lib/pricing/catalog';
import type { Model } from '@/lib/pricing/types';
import {
  formatContext,
  formatCount,
  formatDay,
  formatGap,
  formatMoney,
  formatRate,
  formatShortDay,
} from '@/lib/engine/format';
import type { ComparisonRow, PricedRow } from '@/lib/engine/cost';
import { HelpTip, ReviewBadge } from './Disclosure';
import { CountryFilter } from './CountryFilter';
import { CountryTag, countryName } from './Flag';
import { SpecialtyBadge } from './SpecialtyBadge';
import { SpecializedFilter } from './SpecializedFilter';
import { isSpecialized } from '@/lib/pricing/specialty';
import { Rate, useAsOf } from './PromoRate';
import { rateOn } from '@/lib/pricing/promo';
import { pendingLabel } from '@/lib/pricing/pending';
import { FREE_TIERS_URL } from '@/config';
import { modelSlug } from '@/lib/seo/slug';
import { useNarrow } from './useNarrow';
import { FiltersButton } from './FiltersButton';
import { ModelChips } from './ModelChips';
import { MAX_MODELS } from '@/lib/url/scenario';

const BASE = import.meta.env.BASE_URL;

interface CompareViewProps {
  catalog: Catalog;
  selectedIds: string[];
  onToggle: (id: string) => void;
  /** Selected ISO-3166 alpha-2 codes; empty means every country. */
  countries: string[];
}

/** What the shortlist panel needs, on top of what the chart already takes.
 *  The country selection is this component's own state, not something handed
 *  down to it, which is why it is the one field omitted here. */
interface ComparePageProps extends Omit<CompareViewProps, 'countries'> {
  rows: ComparisonRow[];
  conversationsPerDay: number;
  onOpenEstimate: () => void;
  /** One model's bill for the workload set on Estimate. */
  costFor: (model: Model) => PricedRow;
}

export function CompareView({
  catalog,
  selectedIds,
  rows,
  conversationsPerDay,
  onOpenEstimate,
  onToggle,
  costFor,
}: ComparePageProps) {
  /* One selection for the whole view. The chart and the table are two readings
     of the same list — filtering one and not the other would show a model as a
     dot you could not find in the rows underneath it. */
  const [countries, setCountries] = useState<string[]>([]);
  const asOf = useAsOf();
  const spread = catalog.rateSpread(asOf);
  const priciest = rows.length > 1 ? rows[rows.length - 1] : undefined;
  const narrow = useNarrow();

  /* The chart and the shortlist share a row, and the shortlist is sticky.
     They were stacked: the panel sat in the hero and the chart below it,
     so by the time you were clicking dots the numbers you were changing
     had scrolled off the top of the window. Selecting a model and not
     seeing what it costs is the whole failure this panel was added to
     fix, reintroduced by where it was put. */
  const chart = (
    <div className="compare-layout" key="chart">
      <div className="compare-layout__main">
        <ValueMap
          catalog={catalog}
          selectedIds={selectedIds}
          onToggle={onToggle}
          countries={countries}
          asOf={asOf}
        />
      </div>
      <aside className="hero__aside compare-layout__side" aria-labelledby="shortlist-title">
        <p className="hero__aside-eyebrow">Your shortlist</p>
        <h2 className="hero__aside-title" id="shortlist-title">
          {rows.length > 0 ? 'What your picks cost' : 'Nothing picked yet'}
        </h2>
        {rows.length === 0 ? (
          <p>
            Choose a dot on the chart, or a row in the table, and its monthly bill appears here — priced at
            the workload already set on Estimate.
          </p>
        ) : (
          <>
            <ol className="shortlist">
              {rows.map((row) => (
                <li key={row.model.id}>
                  <span className="shortlist__name">
                    {row.model.displayName}
                    {row.isCheapest && (
                      <b className="shortlist__tag">
                        {row.isCheapestOverYear ? 'CHEAPEST' : 'CHEAPEST TODAY'}
                      </b>
                    )}
                    {row.yearAhead.promo && (
                      <small className="shortlist__promo">
                        until {formatDay(row.yearAhead.promo.until)}, then{' '}
                        {formatMoney(row.yearAhead.promo.perMonthAfter)}/mo
                      </small>
                    )}
                  </span>
                  <span className="shortlist__cost mono">{formatMoney(row.scaled.perMonth)}/mo</span>
                </li>
              ))}
            </ol>
            {priciest && priciest.multipleOfCheapest !== null && priciest.multipleOfCheapest > 1 && (
              <p className="hero__aside-note">
                <b>{priciest.model.displayName}</b> costs {Math.round(priciest.multipleOfCheapest)}× the
                cheapest here — {formatGap(priciest.scaled.perMonth, rows[0]!.scaled.perMonth)} more a month.
              </p>
            )}
            <p className="hero__aside-note">
              At {formatCount(conversationsPerDay)} conversations a day ·{' '}
              <button type="button" className="linklike" onClick={onOpenEstimate}>
                Change the workload
              </button>
            </p>
          </>
        )}
      </aside>
    </div>
  );

  /* On a phone the table is the answer and the chart is the illustration, so
     the table comes first: in the document, not only on screen, so Tab and a
     screen reader meet them in the order they are seen. Keyed, so turning the
     phone moves them without losing a search or a sort. */
  const table = (
    <CatalogTable
      key="table"
      catalog={catalog}
      selectedIds={selectedIds}
      onToggle={onToggle}
      countries={countries}
      onCountries={setCountries}
      asOf={asOf}
      costFor={costFor}
      conversationsPerDay={conversationsPerDay}
    />
  );

  const freeTiers = (
    <p className="subhead">
      Want to try before you pay? <a href={FREE_TIERS_URL}>See which providers have a free tier</a>, in their
      own words.
    </p>
  );

  return (
    <section aria-labelledby="compare-heading">
      <p className="eyebrow">Compare</p>
      <h1 className="headline" id="compare-heading" tabIndex={-1}>
        {spread ? (
          <>
            The most expensive model costs <em>{formatCount(Math.round(spread.multiple))}&nbsp;times</em> the
            cheapest.
          </>
        ) : (
          <>Compare what every model costs.</>
        )}
      </h1>
      <p className="subhead">
        Compare {catalog.primaryModels.length} models by price and by what your workload would cost.
        {/* An invitation the page would refuse is not one: four are chosen from the start. */}
        {selectedIds.length < MAX_MODELS && ' Tick any model to add it to your estimate.'}
      </p>
      {/* The multiple used to divide the priciest *output* rate by the cheapest
          *input* rate, which produced a far larger and entirely meaningless
          number — nobody ever chooses between input and output. Both sides are
          now the same measure, and both are printed, so the arithmetic can be
          checked against the table below. */}
      {spread && (
        <details className="compare-how">
          <summary>How we calculate this</summary>
          <p>
            On a blended rate — input weighted 75%, output 25% — <b>{spread.priciest.displayName}</b> costs{' '}
            {formatRate(spread.priciestRate)}/M against <b>{spread.cheapest.displayName}</b> at{' '}
            {formatRate(spread.cheapestRate)}/M. The same measure on both sides, so the multiple means
            something.
          </p>
        </details>
      )}
      {!narrow && freeTiers}
      {/* Above the chart, not beside the table: it governs both, and a control
          that sits under the thing it filters reads as belonging to the table
          alone. Not on a phone, where the table comes first and has its own. */}
      {!narrow && (
        <CountryFilter
          countries={catalog.countries()}
          selected={countries}
          onChange={setCountries}
          label="Show models from these countries"
        />
      )}
      {narrow ? [table, chart] : [chart, table]}
      {narrow && freeTiers}
    </section>
  );
}

const WIDTH = 860;
const HEIGHT = 430;
const PAD = { left: 64, right: 24, top: 20, bottom: 48 };

/** Rough advance width per character at 13px / 600 weight in the display face.
 *  Estimated, not measured — see `labeled` for why. Erring high is the safe
 *  direction: it drops a borderline label rather than printing an overlap. */
const LABEL_CHAR_W = 7.1;
/** Height above the baseline. Measured, not guessed: a 13px label's box spans
 *  14px above its baseline and 3px below (17px in all). This was 13, one pixel
 *  short, which let two labels one row apart touch without the placement ever
 *  noticing — it surfaced when a rescore put two cheap models at nearly the
 *  same price and capability. */
const LABEL_H = 14;

/** Tried in order. Above the dot reads best; the rest are fallbacks so a
 *  crowded cluster degrades to "moved" before it degrades to "missing". */
const LABEL_SPOTS = [
  { dx: 0, dy: -15, anchor: 'middle' as const },
  { dx: 0, dy: 24, anchor: 'middle' as const },
  { dx: 12, dy: 5, anchor: 'start' as const },
  { dx: -12, dy: 5, anchor: 'end' as const },
  { dx: 11, dy: -11, anchor: 'start' as const },
  { dx: -11, dy: -11, anchor: 'end' as const },
  { dx: 11, dy: 20, anchor: 'start' as const },
  { dx: -11, dy: 20, anchor: 'end' as const },
];
/** A dot and its ring, which another model's label must not rub out. */
const DOT_R = 8;

function ValueMap({ catalog, selectedIds, onToggle, countries, asOf }: CompareViewProps & { asOf: Date }) {
  const [hover, setHover] = useState<{ model: Model; x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // Set when a keyboard toggle is about to move a dot in the document, so the
  // effect below can hand focus back to it once it has landed.
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    const id = refocus.current;
    if (id === null) return;
    refocus.current = null;
    svgRef.current?.querySelector<SVGGElement>(`[data-model="${CSS.escape(id)}"]`)?.focus();
  });

  const points = useMemo(() => {
    // Only models with a capability estimate are plotted.
    //
    // Substituting a default for the rest drew 26 models along one flat line at
    // exactly 70, which reads as a finding and is an artifact. A model without
    // a score is not in the middle of the axis; it is not on the axis.
    //
    // The country filter narrows the pool *before* the axes are scaled, which
    // is the point of filtering a chart at all: with only the Chinese models
    // left, the price axis spans their range rather than leaving them bunched
    // against one edge of a scale drawn for models that are no longer shown.
    // Every point on the map is a click that adds a model to the estimate, so
    // only models that are still sold are plotted.
    // Specialized models (healthcare, legal, …) are never scored or plotted:
    // the map compares general-purpose models, and counting them as "unscored"
    // would suggest a score is merely missing.
    const inScope = catalog.selectableModels.filter(
      (m) => catalog.inCountries(m, countries) && !isSpecialized(m),
    );
    const models = inScope.filter((m) => Catalog.blendedRate(m, asOf) > 0 && m.capabilityIndex !== undefined);
    if (models.length === 0) return null;

    const rates = models.map((m) => Catalog.blendedRate(m, asOf));
    const min = Math.min(...rates) * 0.8;
    const max = Math.max(...rates) * 1.25;
    const capabilities = models.map((m) => m.capabilityIndex ?? 0);
    const capMin = Math.min(...capabilities) - 4;
    const capMax = Math.max(...capabilities) + 4;

    const x = (rate: number) =>
      PAD.left +
      ((Math.log10(rate) - Math.log10(min)) / (Math.log10(max) - Math.log10(min))) *
        (WIDTH - PAD.left - PAD.right);
    const y = (capability: number) =>
      PAD.top + ((capMax - capability) / (capMax - capMin)) * (HEIGHT - PAD.top - PAD.bottom);

    return {
      models: models.map((model) => ({
        model,
        cx: x(Catalog.blendedRate(model, asOf)),
        cy: y(model.capabilityIndex ?? 0),
      })),
      xTicks: [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]
        .filter((v) => v >= min && v <= max)
        .map((v) => ({ v, x: x(v) })),
      yTicks: tickRange(capMin, capMax).map((v) => ({ v, y: y(v) })),
      unscored: inScope.length - models.length,
      scoped: inScope.length,
    };
  }, [catalog, countries, asOf]);

  /**
   * Where each label goes, or whether it goes at all.
   *
   * Choosing *which* models to label was never the problem — the extremes of
   * each axis plus the current selection is the right set. The problem is that
   * they were all drawn 15px above their dot regardless of what was already
   * there, and the top-right of this chart is a cluster: four frontier models
   * within a few points of capability and a couple of dollars of each other,
   * whose names then printed straight through one another.
   *
   * So each label is placed by trying four positions in order and taking the
   * first that hits nothing already placed. A label that fits nowhere is
   * dropped rather than overlapped — it is still in the tooltip on hover and
   * in the table below, which is where the precise reading happens anyway. An
   * unreadable label is worse than no label: it damages its neighbor too.
   *
   * Widths are estimated from character count rather than measured. Measuring
   * needs a laid-out DOM, which would move this into an effect and a second
   * render pass for a chart that is decoration around a table.
   */
  const labeled = useMemo(() => {
    const placements = new Map<string, { x: number; y: number; anchor: 'middle' | 'start' | 'end' }>();
    if (!points) return placements;

    const byPrice = [...points.models].sort(
      (a, b) => Catalog.blendedRate(a.model, asOf) - Catalog.blendedRate(b.model, asOf),
    );
    const byCapability = [...points.models].sort(
      (a, b) => (b.model.capabilityIndex ?? 0) - (a.model.capabilityIndex ?? 0),
    );

    // Selected models are labeled first, so a crowded corner drops a
    // background model rather than the one the reader just picked.
    const wanted = [
      ...selectedIds,
      ...byCapability.slice(0, 4).map((p) => p.model.id),
      ...byPrice.slice(0, 3).map((p) => p.model.id),
      ...byPrice.slice(-3).map((p) => p.model.id),
    ];

    const taken: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const hits = (box: (typeof taken)[number]) =>
      taken.some((t) => box.x1 < t.x2 && box.x2 > t.x1 && box.y1 < t.y2 && box.y2 > t.y1);

    for (const id of new Set(wanted)) {
      const point = points.models.find((p) => p.model.id === id);
      if (!point) continue;
      const width = point.model.displayName.length * LABEL_CHAR_W;
      const coversDot = (box: (typeof taken)[number]) =>
        points.models.some(
          (other) =>
            other !== point &&
            box.x1 < other.cx + DOT_R &&
            box.x2 > other.cx - DOT_R &&
            box.y1 < other.cy + DOT_R &&
            box.y2 > other.cy - DOT_R,
        );

      // Clear of every other dot first. A model the reader chose is named even
      // where there is no such place; one we chose to name is not.
      const chosen = selectedIds.includes(id);
      const attempts = [true, ...(chosen ? [false] : [])].flatMap((clear) =>
        LABEL_SPOTS.map((spot) => ({ spot, clear })),
      );
      for (const { spot, clear } of attempts) {
        const x = point.cx + spot.dx;
        const y = point.cy + spot.dy;
        const x1 = spot.anchor === 'middle' ? x - width / 2 : spot.anchor === 'start' ? x : x - width;
        const box = { x1, y1: y - LABEL_H, x2: x1 + width, y2: y + 3 };
        // Inside the plot area, not merely inside the svg. The first version
        // bounded against the svg edge, which let a label for a cheap model
        // spill left into the axis gutter and print over the y-axis tick
        // numbers — a collision the model-versus-model check could not see,
        // because a tick is not a model.
        if (
          box.x1 < PAD.left ||
          box.x2 > WIDTH - PAD.right ||
          box.y1 < PAD.top ||
          box.y2 > HEIGHT - PAD.bottom
        ) {
          continue;
        }
        if (hits(box) || (clear && coversDot(box))) continue;
        taken.push(box);
        placements.set(id, { x, y, anchor: spot.anchor });
        break;
      }
    }
    return placements;
  }, [points, selectedIds, asOf]);

  // Rendering nothing is right when the catalog simply carries no capability
  // estimates. It is wrong when the reader's own filter is what emptied the
  // chart: a control that makes a whole panel vanish without saying so looks
  // like a fault, and the way back out is no longer on screen.
  if (!points) {
    if (countries.length === 0) return null;
    return (
      <div className="value-map" id="panel-valuemap">
        <h2 className="value-map__title">Price against capability</h2>
        <p className="state-message">
          No model from {countries.map(countryName).join(' or ')} carries a capability estimate, so there is
          nothing to plot. They are all in the table below.
        </p>
      </div>
    );
  }

  // Stable: models keep their order within each group, so only a model that
  // joins or leaves the estimate moves.
  const drawn = [...points.models].sort(
    (a, b) => Number(selectedIds.includes(a.model.id)) - Number(selectedIds.includes(b.model.id)),
  );

  return (
    <div className="value-map" id="panel-valuemap">
      <h2 className="value-map__title">
        Price against capability
        <HelpTip label="Capability axis">
          The capability axis is an illustrative ordering, not a benchmark. It exists to spread the models
          apart so the price axis is readable — never to tell you which model is better at your task. Models
          with no estimate are not plotted; all of them are in the table below.
        </HelpTip>
      </h2>
      {/* A wide chart squeezed onto a phone becomes an unreadable poster.
          Scrolling inside its own box keeps it legible and stops the page
          scrolling sideways; on a small screen the table underneath is the real
          answer, which is why it is sortable and selectable. */}
      <div className="value-map__scroll">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="group"
          aria-label={`Scatter plot of ${points.models.length} models: blended price on a logarithmic x axis against an illustrative capability index on the y axis. Each point can be focused and activated to add that model to the estimate. The full data is in the table below.`}
          onMouseLeave={() => setHover(null)}
        >
          {points.xTicks.map((tick) => (
            <g key={`x-${tick.v}`}>
              <line
                x1={tick.x}
                y1={PAD.top}
                x2={tick.x}
                y2={HEIGHT - PAD.bottom}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text
                x={tick.x}
                y={HEIGHT - PAD.bottom + 18}
                textAnchor="middle"
                fontSize="13"
                fontFamily="var(--font-mono)"
                fill="var(--muted)"
              >
                ${tick.v}
              </text>
            </g>
          ))}
          {points.yTicks.map((tick) => (
            <g key={`y-${tick.v}`}>
              <line
                x1={PAD.left}
                y1={tick.y}
                x2={WIDTH - PAD.right}
                y2={tick.y}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text
                x={PAD.left - 10}
                y={tick.y + 4}
                textAnchor="end"
                fontSize="13"
                fontFamily="var(--font-mono)"
                fill="var(--muted)"
              >
                {tick.v}
              </text>
            </g>
          ))}
          <text
            x={(PAD.left + WIDTH - PAD.right) / 2}
            y={HEIGHT - 6}
            textAnchor="middle"
            fontSize="13"
            fill="var(--muted)"
          >
            Cheaper ← price per 1M tokens → more expensive
          </text>
          <text
            x={16}
            y={(PAD.top + HEIGHT - PAD.bottom) / 2}
            textAnchor="middle"
            fontSize="13"
            fill="var(--muted)"
            transform={`rotate(-90 16 ${(PAD.top + HEIGHT - PAD.bottom) / 2})`}
          >
            Capability (our estimate)
          </text>

          {/* Dots in the estimate are drawn last, so they sit on top. Each dot's
              invisible hit area is much larger than the dot, and a later dot's
              is drawn over an earlier dot's visible mark, so two models close
              together left the earlier one unclickable: a mouse click on it
              landed on its neighbor. That is worst for a dot already in the
              estimate, the one you click to take back out. DeepSeek V4 Flash
              was buried this way under MiMo V2.6 Pro once a rescore put the two
              four pixels apart. Keyboard users are unaffected, but a node moved
              in the document loses focus, so a keyboard toggle puts it back. */}
          {drawn.map(({ model, cx, cy }) => {
            const selected = selectedIds.includes(model.id);
            // The rates in force, not the catalog's standard ones — the same
            // figures the tooltip and the table show. A promotion is named,
            // since a bare number cannot carry a marker inside an aria-label.
            const input = rateOn(model, 'input', asOf);
            const output = rateOn(model, 'output', asOf);
            const promo = input.promo ?? output.promo;
            return (
              <g key={model.id}>
                {/* Each mark is a real control: focusable, activated by Enter or
                    Space, and named. Click handlers on a bare <circle> left the
                    chart's only interaction reachable by mouse alone. */}
                <g
                  className="value-map__point"
                  data-model={model.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected}
                  aria-label={`${model.displayName}, ${formatRate(input.value ?? model.pricing.input)} in and ${formatRate(
                    output.value ?? model.pricing.output,
                  )} out per million tokens${promo ? ` (promotional rates until ${formatDay(promo.until)})` : ''}. ${
                    selected ? 'In your estimate' : 'Add to your estimate'
                  }.`}
                  onClick={() => onToggle(model.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      refocus.current = model.id;
                      onToggle(model.id);
                    }
                    if (event.key === 'Escape') setHover(null);
                  }}
                  onFocus={(event) => {
                    // Position from the dot's own box, not (0, 0). The tooltip
                    // renders only when `hover.x > 0`, so focusing a dot set the
                    // state and then displayed nothing — a sighted keyboard user
                    // tabbed through every dot and saw no name for any of them.
                    // The aria-label carried it all along, which is why this went
                    // unnoticed: a screen reader was never affected.
                    const box = event.currentTarget.getBoundingClientRect();
                    setHover({ model, x: box.left + box.width / 2, y: box.top });
                  }}
                  onBlur={() => setHover(null)}
                  onMouseMove={(event) => setHover({ model, x: event.clientX, y: event.clientY })}
                  onMouseLeave={() => setHover(null)}
                >
                  {/* A generous invisible hit area: the visible dot is 6px
                      across, far under any usable touch target. */}
                  <circle cx={cx} cy={cy} r={22} fill="transparent" />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={selected ? 8 : 6}
                    fill={selected ? 'var(--accent)' : 'transparent'}
                    stroke={selected ? 'var(--accent)' : 'var(--muted)'}
                    strokeWidth="2"
                  />
                </g>
              </g>
            );
          })}
          {/* After every dot, with an outline in the panel's color, so no dot
              crosses a letter. */}
          {drawn.map(({ model }) => {
            const spot = labeled.get(model.id);
            return (
              spot && (
                <text
                  key={model.id}
                  x={spot.x}
                  y={spot.y}
                  textAnchor={spot.anchor}
                  fontSize="13"
                  fontWeight="600"
                  fill="var(--ink)"
                  stroke="var(--surface)"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  pointerEvents="none"
                >
                  {model.displayName}
                </text>
              )
            );
          })}
        </svg>
      </div>
      <p className="value-map__caption">
        <b>
          <span className="for-mouse">Hover or tab to any dot</span>
          <span className="for-touch">Tap any dot</span>
        </b>{' '}
        for its name, price and provider — only the extremes are labeled, to keep the chart readable. Filled
        dots are in your estimate; choose any dot to add or remove it. Blended price weights input 75% /
        output 25%, on a logarithmic scale.{' '}
        {points.unscored > 0 && (
          <>
            <b>{points.unscored}</b> of {points.scoped} models have no capability estimate and so are not
            plotted; every one of them is in the table below.
          </>
        )}
      </p>
      {hover && hover.x > 0 && (
        <div className="chart-tooltip" style={{ left: hover.x + 14, top: hover.y - 10 }}>
          <b>{hover.model.displayName}</b> · {catalog.providerName(hover.model)}
          <br />
          in <Rate model={hover.model} field="input" asOf={asOf} suffix="/M" /> · out{' '}
          <Rate model={hover.model} field="output" asOf={asOf} suffix="/M" />
        </div>
      )}
    </div>
  );
}

type SortKey = 'name' | 'provider' | 'input' | 'output' | 'context' | 'cost';

/** Drawn with the view itself; the rest follow a moment later, so opening Compare answers at once. */
const FIRST_ROWS = 40;
/** What a phone shows before "Show all". */
const PHONE_ROWS = 25;

/** The phone's Sort menu. Each opens in the direction somebody choosing it means. */
const SORTS: { key: SortKey; label: string; asc: boolean }[] = [
  { key: 'input', label: 'Input price', asc: true },
  { key: 'output', label: 'Output price', asc: true },
  { key: 'cost', label: 'Your cost', asc: true },
  { key: 'context', label: 'Context', asc: false },
  { key: 'name', label: 'Name', asc: true },
];

function sortPhrase({ key, asc }: { key: SortKey; asc: boolean }): string {
  const price = asc ? 'cheapest' : 'most expensive';
  switch (key) {
    case 'input':
      return `${price} input first`;
    case 'output':
      return `${price} output first`;
    case 'cost':
      return `${asc ? 'lowest' : 'highest'} cost first`;
    case 'context':
      return `${asc ? 'smallest' : 'largest'} context first`;
    default:
      return asc ? 'A to Z' : 'Z to A';
  }
}

/** Minimum context choices. Round figures a buyer actually has in mind. */
const CONTEXT_FLOORS = [
  { value: 0, label: 'Any' },
  { value: 128_000, label: '128K' },
  { value: 200_000, label: '200K' },
  { value: 500_000, label: '500K' },
  { value: 1_000_000, label: '1M' },
] as const;

/** The table also *sets* the country filter, where the chart only reads it. */
interface CatalogTableProps extends CompareViewProps {
  onCountries: (next: string[]) => void;
  asOf: Date;
  costFor: (model: Model) => PricedRow;
  conversationsPerDay: number;
}

function CatalogTable({
  catalog,
  selectedIds,
  onToggle,
  countries,
  onCountries,
  asOf,
  costFor,
  conversationsPerDay,
}: CatalogTableProps) {
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'input', asc: true });
  const [showRetired, setShowRetired] = useState(false);
  /* Like the country filter, local and not remembered: a filter that outlives
     the visit is one somebody has to recall setting to explain a short list. */
  const [query, setQuery] = useState('');
  const [minContext, setMinContext] = useState(0);
  /* Specialized models are listed, labeled, unless the reader hides them; a
     search still finds them, as it does in the Estimate picker. */
  const [showSpecialized, setShowSpecialized] = useState(true);
  const narrow = useNarrow();
  const [showAll, setShowAll] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const countRef = useRef<HTMLElement>(null);
  const [settled, setSettled] = useState(false);
  useEffect(() => startTransition(() => setSettled(true)), []);

  /* The country filter is the outer of the two, and the "(N hidden)" count
     beside the retired checkbox is counted inside it. Measuring that against
     the whole catalog would report the country filter's work as the retired
     filter's, and offer a checkbox that cannot bring those rows back. */
  const inScope = useMemo(
    () => catalog.models.filter((model) => catalog.inCountries(model, countries)),
    [catalog, countries],
  );

  /* The bill for the workload on Estimate, for every model in scope. Priced
     once per change of workload or scope, not once per sort click. This is the
     same function the Estimate cards use. A model with no price for the case
     (it cannot run it) still gets its number; the cost says what the rates
     imply, and the table does not claim the task is within the model's reach. */
  const monthly = useMemo(() => {
    const byId = new Map<string, number>();
    for (const model of inScope) byId.set(model.id, costFor(model).scaled.perMonth);
    return byId;
  }, [inScope, costFor]);

  const rows = useMemo(() => {
    // Sorted on the figure the cell prints. Ordering by the standard rate while
    // showing the promotional one would put a $0.75 row where a $1.50 row
    // belongs, in a column that claims to be sorted.
    const value = (model: Model): string | number => {
      switch (sort.key) {
        case 'name':
          return model.displayName;
        case 'provider':
          return catalog.providerName(model);
        case 'output':
          return rateOn(model, 'output', asOf).value ?? model.pricing.output;
        case 'context':
          return model.contextWindow;
        case 'cost':
          return monthly.get(model.id) ?? 0;
        default:
          return rateOn(model, 'input', asOf).value ?? model.pricing.input;
      }
    };
    // Retired and unlisted rows are kept but hidden by default: they inflate
    // the count and invite someone to price a model they cannot call.
    const needle = query.trim().toLowerCase();
    const visible = inScope.filter(
      (m) =>
        (showRetired || (m.status === 'current' && m.provenance.stale !== true)) &&
        m.contextWindow >= minContext &&
        (needle !== '' || showSpecialized || !isSpecialized(m)) &&
        (needle === '' ||
          `${m.displayName} ${m.id} ${catalog.providerName(m)} ${m.specialty ?? ''}`
            .toLowerCase()
            .includes(needle)),
    );
    return visible.sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const comparison =
        typeof va === 'string' && typeof vb === 'string' ? va.localeCompare(vb) : Number(va) - Number(vb);
      return comparison * (sort.asc ? 1 : -1);
    });
  }, [catalog, inScope, sort, showRetired, asOf, monthly, query, minContext, showSpecialized]);

  // Counted against the status filter alone, so the checkbox's "(N hidden)"
  // keeps meaning "retired and unlisted" and is not inflated by a search.
  const hidden = inScope.filter((m) => m.status !== 'current' || m.provenance.stale === true).length;
  const filtered = query.trim() !== '' || minContext > 0;
  // What the status checkbox leaves in play, before a search or context floor.
  const statusEligible = showRetired
    ? inScope
    : inScope.filter((m) => m.status === 'current' && m.provenance.stale !== true);
  const eligible =
    showSpecialized || query.trim() !== ''
      ? statusEligible.length
      : statusEligible.filter((m) => !isSpecialized(m)).length;

  const shown = narrow && !showAll ? rows.slice(0, PHONE_ROWS) : settled ? rows : rows.slice(0, FIRST_ROWS);

  const header = (key: SortKey, label: string, alignLeft = false) => (
    <th
      role="columnheader"
      scope="col"
      className={alignLeft ? 'align-left' : undefined}
      aria-sort={sort.key === key ? (sort.asc ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => setSort((prev) => ({ key, asc: prev.key === key ? !prev.asc : true }))}
        title={`Sort by ${label}`}
      >
        {label}
        {/* Every sortable column carries a marker, not just the active one.
            With an arrow on the sorted column alone there was nothing to say
            the other five could be clicked at all — the affordance only
            appeared once you had already found it. */}
        <span className={`sort-mark${sort.key === key ? ' is-active' : ''}`} aria-hidden="true">
          {sort.key === key ? (sort.asc ? '▲' : '▼') : '⇅'}
        </span>
      </button>
    </th>
  );

  const full = selectedIds.length >= MAX_MODELS;
  const filterCount =
    countries.length + (minContext > 0 ? 1 : 0) + (showSpecialized ? 0 : 1) + (showRetired ? 1 : 0);
  const contextFilter = (
    <label className="table-filters__context" htmlFor="catalog-min-context">
      Minimum context
      <select
        id="catalog-min-context"
        value={minContext}
        onChange={(event) => setMinContext(Number(event.target.value))}
      >
        {CONTEXT_FLOORS.map((floor) => (
          <option key={floor.value} value={floor.value}>
            {floor.label}
          </option>
        ))}
      </select>
    </label>
  );
  const count = (
    <>
      {selectedIds.length} of {MAX_MODELS} chosen.{' '}
      {full ? 'Remove one to add another.' : 'Tick a model to add it.'}
    </>
  );
  const chips = (
    <ModelChips models={catalog.getAll([...selectedIds])} onRemove={onToggle} fallbackFocus={countRef} />
  );
  const costNote = (
    <>
      <b>Your cost</b> is the bill for the workload on Estimate ({formatCount(conversationsPerDay)}{' '}
      conversations a day). Cheapest per month is not the same as best for the job: a low price does not show
      that a model can do your task.
    </>
  );

  return (
    <>
      <div className="table-controls table-filters">
        <input
          {...PRIVATE_BOX}
          id="catalog-search"
          className="search-input table-filters__search"
          type="search"
          value={query}
          placeholder="Search models or providers…"
          aria-label="Search the table by model or provider"
          onChange={(event) => setQuery(event.target.value)}
        />
        {/* A phone keeps the filters behind one button, as the calculator does,
            so the first prices are in the first screen. */}
        {narrow ? (
          <FiltersButton
            open={filtersOpen}
            controls="catalog-filters"
            count={filterCount}
            onToggle={() => setFiltersOpen((open) => !open)}
          />
        ) : (
          contextFilter
        )}
      </div>
      {/* The same country control as the one above the chart, driving the same
          state. Repeated rather than moved: this table is the full catalog, so
          by the time you have scrolled far enough to want a different country
          the chips at the top of the page are long gone. Both instances stay in
          step because neither owns the state. */}
      <div className="table-controls" id="catalog-filters" hidden={narrow && !filtersOpen}>
        <CountryFilter
          countries={catalog.countries()}
          selected={countries}
          onChange={onCountries}
          label="Show models from these countries, repeated beside the table"
        />
        {narrow && contextFilter}
        <SpecializedFilter
          catalog={catalog}
          checked={showSpecialized}
          onChange={setShowSpecialized}
          searching={query.trim() !== ''}
          among={statusEligible}
        />
        <label className="check-inline">
          <input
            type="checkbox"
            checked={showRetired}
            onChange={(event) => setShowRetired(event.target.checked)}
          />
          Show legacy, deprecated and unlisted models
          {hidden > 0 && !showRetired ? ` (${hidden} hidden)` : ''}
        </label>
      </div>
      {/* How many are chosen, and the way to swap one: a fifth tick is refused. */}
      {narrow ? (
        <details className="chosen">
          <summary id="chosen-count" ref={countRef}>
            {count}
          </summary>
          {chips}
        </details>
      ) : (
        <div className="chosen">
          <p
            id="chosen-count"
            className="selection-count"
            ref={countRef as RefObject<HTMLParagraphElement>}
            tabIndex={-1}
          >
            {count}
          </p>
          {chips}
        </div>
      )}
      {/* Says what is on screen and why, and how to get the rest back. A
          context floor or a search that quietly shortens the list is the same
          failure as a country filter nobody remembers setting. */}
      <p className="table-filters__status" role="status">
        {!narrow && (
          <>
            {rows.length} of {eligible} models shown
          </>
        )}
        {filtered && (
          <>
            {!narrow && ' · '}
            <button
              type="button"
              className="linklike"
              onClick={() => {
                setQuery('');
                setMinContext(0);
              }}
            >
              Clear search and context filter
            </button>
          </>
        )}
        {!narrow && <> · {costNote}</>}
      </p>
      {/* Phones only: the column titles, which are what sorts the table
          elsewhere, have no columns to sit on there. */}
      <div className="table-bar">
        <span>
          <b>
            {rows.length} {rows.length === 1 ? 'model' : 'models'}
          </b>{' '}
          · {sortPhrase(sort)}
        </span>
        <label className="table-bar__sort">
          <span>Sort</span>
          <select
            value={sort.key}
            onChange={(event) => {
              const next = SORTS.find((option) => option.key === event.target.value);
              if (next) setSort({ key: next.key, asc: next.asc });
            }}
          >
            {SORTS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-wrap table-wrap--catalog">
        {/* The roles are what a table already has. They are spelled out because a
            phone lays each row out as a grid (app.css), and a browser drops a
            table's meaning along with its display type. */}
        <table className="catalog" role="table">
          <caption className="visually-hidden">
            Every tracked model with its published rates, context window and data source. The first column
            adds a model to your estimate.
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              {/* Not a sort button, so it needs the padding the other headers
                  get from theirs — without it the label sat flush left while the
                  checkboxes below were indented. */}
              <th className="align-left col-use" role="columnheader" scope="col">
                <span className="visually-hidden">In your estimate</span>
                <span aria-hidden="true">Use</span>
              </th>
              {header('name', 'Model', true)}
              {header('provider', 'Provider', true)}
              {header('input', 'Input $/1M')}
              {header('output', 'Output $/1M')}
              {header('context', 'Context')}
              {header('cost', 'Your cost /mo')}
              <th className="align-left col-source" role="columnheader" scope="col">
                Source
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {shown.map((model) => {
              const provider = catalog.provider(model);
              // A phone row has room for the company, not "(SubQ)" as well.
              const providerCompany = catalog.providerName(model).replace(/ \(.*\)$/, '');
              const sourceUrl = model.provenance.verifiedUrl ?? provider?.pricingUrl;
              const vendor = isVendorChecked(model.provenance);
              const { promo } = rateOn(model, 'input', asOf);
              return (
                <tr key={model.id} role="row">
                  <td className="align-left col-use" role="cell">
                    {/* Selection from the table, not only from the chart: a plot
                        point is a poor control on a phone and unusable with a
                        screen reader alone. A retired row is shown as a record
                        but cannot be ticked; one already ticked can still be
                        unticked, so the control never traps a selection. */}
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(model.id)}
                      disabled={!Catalog.isSelectable(model) && !selectedIds.includes(model.id)}
                      aria-describedby={full && !selectedIds.includes(model.id) ? 'chosen-count' : undefined}
                      aria-label={
                        model.aliasOf
                          ? `${model.displayName} is an alias for ${model.aliasOf} — select that instead`
                          : !Catalog.isSelectable(model)
                            ? `${model.displayName} has been retired by its vendor and cannot be added`
                            : `${model.displayName} in your estimate`
                      }
                      onChange={() => onToggle(model.id)}
                    />
                  </td>
                  <th className="align-left col-name" role="rowheader" scope="row">
                    {/* The same rule the page builder uses: an alias or a row its source
                        dropped has no price page, so its name stays plain text. */}
                    {!model.aliasOf && model.provenance.stale !== true ? (
                      <a className="model-name" href={`${BASE}models/${modelSlug(model.id)}/`}>
                        {model.displayName}
                      </a>
                    ) : (
                      <span className="model-name">{model.displayName}</span>
                    )}{' '}
                    <SpecialtyBadge model={model} />{' '}
                    {promo && <span className="badge badge--intro wide-only">INTRO PRICE</span>}
                    {model.aliasOf && <span className="pill">alias</span>}
                    {model.status !== 'current' && (
                      <span className="pill">{model.status === 'deprecated' ? 'retired' : model.status}</span>
                    )}
                    {model.provenance.stale && <span className="pill">unlisted</span>}
                  </th>
                  <td className="align-left col-provider" role="cell">
                    {providerCompany}
                    <span className="wide-only">
                      {catalog.providerName(model).slice(providerCompany.length)}{' '}
                      <CountryTag country={provider?.country} />
                    </span>
                    <span className="phone-only"> · {formatContext(model.contextWindow)} context</span>
                  </td>
                  <td className="mono col-input" role="cell">
                    <Rate model={model} field="input" asOf={asOf} column />
                    <span className="phone-only"> in ·&nbsp;</span>
                  </td>
                  <td className="mono col-output" role="cell">
                    <Rate model={model} field="output" asOf={asOf} column />
                    <span className="phone-only"> out</span>
                  </td>
                  <td className="mono col-context" role="cell">
                    {formatContext(model.contextWindow)}
                  </td>
                  <td className="mono col-cost" role="cell">
                    {formatMoney(monthly.get(model.id) ?? 0)}
                    <small className="phone-only">/mo</small>
                  </td>
                  <td className="align-left source-cell" role="cell">
                    {promo && (
                      <span className="phone-only">
                        <span className="badge badge--intro">INTRO PRICE</span> until{' '}
                        {formatShortDay(promo.until)} ·{' '}
                      </span>
                    )}
                    {/* "Every number shows its work" is only true if the work is
                        a link somebody can follow. */}
                    {sourceUrl ? (
                      <a href={sourceUrl} target="_blank" rel="noreferrer noopener">
                        {vendor ? 'Vendor page' : 'Public price feed'}
                      </a>
                    ) : (
                      <span>{vendor ? 'Vendor page' : 'Public price feed'}</span>
                    )}{' '}
                    {vendor ? (
                      <b className="source-cell__tick" aria-hidden="true">
                        ✓
                      </b>
                    ) : (
                      '·'
                    )}{' '}
                    <span className="source-cell__date" title={checkedPhrase(model.provenance)}>
                      {formatShortDay(model.provenance.lastVerified)}
                    </span>{' '}
                    {model.provenance.needsReview && (
                      <ReviewBadge
                        note={model.provenance.reviewNote}
                        verifiedUrl={sourceUrl}
                        label={pendingLabel(model)}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr role="row" className="catalog__empty">
                <td className="align-left" role="cell" colSpan={8}>
                  {filtered
                    ? 'No model matches that search and minimum context. Clear the filter to see the whole list.'
                    : countries.length > 0
                      ? `No models from ${countries.map(countryName).join(' or ')} are listed.`
                      : 'No models to list.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {narrow && !showAll && rows.length > PHONE_ROWS && (
        <button type="button" className="button show-all" onClick={() => setShowAll(true)}>
          Show all {rows.length} models
        </button>
      )}
      {narrow && <p className="table-filters__status">{costNote}</p>}
    </>
  );
}

function tickRange(min: number, max: number): number[] {
  const start = Math.ceil(min / 10) * 10;
  const ticks: number[] = [];
  for (let value = start; value <= max; value += 10) ticks.push(value);
  return ticks;
}
