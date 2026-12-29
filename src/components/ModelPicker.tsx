import { memo, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Catalog } from '@/lib/pricing/catalog';
import type { Model } from '@/lib/pricing/types';
import { rateOn } from '@/lib/pricing/promo';
import { formatRateColumn } from '@/lib/engine/format';
import { announce } from '@/lib/announce';
import { popularModels } from '@/lib/select/popular-models';
import { MAX_MODELS } from '@/lib/url/scenario';
import { CountryFilter, emptyReason } from './CountryFilter';
import { ReviewBadge } from './Disclosure';
import { CountryTag } from './Flag';
import { SkipLink } from './SkipLink';
import { Rate } from './PromoRate';
import { SpecialtyBadge } from './SpecialtyBadge';
import { SpecializedFilter } from './SpecializedFilter';

interface ModelPickerProps {
  catalog: Catalog;
  selectedIds: readonly string[];
  asOf: Date;
  search: string;
  onSearch: (value: string) => void;
  onToggle: (id: string) => void;
  onClear: () => void;
}

/**
 * Step 1's chooser: what is being compared, then the list to change it from.
 *
 * The chosen models used to be named nowhere: the panel said "4 of 4 selected"
 * and showed five unticked boxes, because the list is alphabetical. They are
 * chips now, each with its own way out, and the list opens on the latest
 * releases from the vendors people know.
 */
export function ModelPicker({
  catalog,
  selectedIds,
  asOf,
  search,
  onSearch,
  onToggle,
  onClear,
}: ModelPickerProps) {
  /* Local, like the search box beside it, and deliberately not persisted: a
     country filter that survives a reload is a filter somebody has to remember
     setting weeks ago to explain why half the catalog is missing. */
  const [countries, setCountries] = useState<string[]>([]);
  /* Specialized models (healthcare, legal, …) are listed by default, labeled;
     this hides them from the resting list. A search still finds them. */
  const [showSpecialized, setShowSpecialized] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  /* Phones only: the list waits behind a button, so the bill is not five
     screens down (app.css hides the button, and shows the list, everywhere else). */
  const [listOpen, setListOpen] = useState(false);
  const countRef = useRef<HTMLSpanElement>(null);

  const groups = catalog.byProvider(search, countries, { specialized: showSpecialized });
  const searching = search.trim() !== '';
  const popular = searching || countries.length > 0 ? [] : popularModels(catalog);
  const chosen = catalog.getAll([...selectedIds]);
  const full = selectedIds.length >= MAX_MODELS;
  const found = groups.reduce((total, group) => total + group.models.length, 0);
  const foundSentence = searching
    ? found === 0
      ? emptyReason(search, countries)
      : `${found} ${found === 1 ? 'model matches' : 'models match'} “${search.trim()}”.`
    : '';
  // Said once typing pauses, not once a letter.
  useEffect(() => {
    if (!foundSentence) return;
    const timer = window.setTimeout(() => announce(foundSentence), 700);
    return () => window.clearTimeout(timer);
  }, [foundSentence]);
  const filterCount = countries.length + (showSpecialized ? 0 : 1);

  // The button pressed is about to disappear, so focus moves to the nearest
  // chip left, or to the count, instead of falling back to the top of the page.
  const removeChip = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    const item = event.currentTarget.parentElement;
    const next = item?.nextElementSibling ?? item?.previousElementSibling;
    (next?.querySelector('button') ?? countRef.current)?.focus();
    onToggle(id);
  };

  const row = (model: Model) => (
    <ModelRow
      key={model.id}
      model={model}
      checked={selectedIds.includes(model.id)}
      asOf={asOf}
      provider={catalog.providerName(model)}
      pricingUrl={catalog.provider(model)?.pricingUrl}
      onToggle={onToggle}
    />
  );

  return (
    <div className={`picker${full ? ' picker--full' : ''}${listOpen ? ' picker--open' : ''}`}>
      <div className="tray">
        <div className="tray__head">
          <span className="selection-count" ref={countRef} tabIndex={-1}>
            Comparing {selectedIds.length} of {MAX_MODELS}
          </span>
          {/* Clears the selection only: the workload, the scale and any pasted
              text survive, which is the whole point of changing models. */}
          {selectedIds.length > 0 && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                countRef.current?.focus();
                onClear();
              }}
            >
              Clear all
            </button>
          )}
        </div>
        {/* `role="list"` because `list-style: none` strips list semantics in Safari. */}
        {chosen.length > 0 && (
          <ul className="tray__chips" role="list" aria-label="Models being compared">
            {chosen.map((model) => (
              <li key={model.id}>
                <button type="button" className="chip" onClick={(event) => removeChip(event, model.id)}>
                  <span className="visually-hidden">Remove</span>{' '}
                  <span className="chip__name">{model.displayName}</span>
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        className="button picker__toggle"
        aria-expanded={listOpen}
        aria-controls="model-browser"
        onClick={() => setListOpen((open) => !open)}
      >
        {listOpen ? 'Done choosing' : 'Add or change models'}
      </button>

      <div className="picker__browser" id="model-browser">
        <div className="picker__find">
          <input
            className="search-input"
            type="search"
            value={search}
            placeholder={`Search ${catalog.primaryModels.length} models · ${catalog.providers.length} providers…`}
            aria-label="Search models"
            onChange={(event) => onSearch(event.target.value)}
          />
          <button
            type="button"
            className="button picker__filters-button"
            aria-expanded={filtersOpen}
            aria-controls="model-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 4.5h12M4.5 8h7M6.5 11.5h3" />
            </svg>
            Filters
            {/* A filter left on behind a closed button would make the catalog
                look short with nothing to say why. */}
            {filterCount > 0 && (
              <>
                {' '}
                <span className="picker__filters-count">
                  {filterCount} <span className="visually-hidden">on</span>
                </span>
              </>
            )}
          </button>
        </div>
        <div id="model-filters" hidden={!filtersOpen}>
          <CountryFilter
            countries={catalog.countries()}
            selected={countries}
            onChange={setCountries}
            label="Show models from these countries"
          />
          <SpecializedFilter
            catalog={catalog}
            checked={showSpecialized}
            onChange={setShowSpecialized}
            searching={searching}
          />
        </div>
        {full && <p className="picker__hint">Remove one to add another.</p>}
        <SkipLink to="workload-title">Skip to workload</SkipLink>
        <div className="model-list" role="group" aria-label="Available models">
          {popular.length > 0 && (
            <ModelGroup id="popular" name="Popular and new">
              {popular.map(row)}
            </ModelGroup>
          )}
          {groups.map((group) => (
            <ModelGroup
              key={group.provider.id}
              id={group.provider.id}
              name={group.provider.name}
              tag={<CountryTag country={group.provider.country} />}
            >
              {group.models.map(row)}
            </ModelGroup>
          ))}
          {groups.length === 0 && <p className="state-message">{emptyReason(search, countries)}</p>}
        </div>
      </div>
    </div>
  );
}

function ModelGroup({
  id,
  name,
  tag,
  children,
}: {
  id: string;
  name: string;
  tag?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-labelledby={`model-group-${id}`}>
      <div className="model-group">
        <span id={`model-group-${id}`}>{name}</span>
        {tag}
      </div>
      {children}
    </div>
  );
}

const ModelRow = memo(function ModelRow({
  model,
  checked,
  asOf,
  provider,
  pricingUrl,
  onToggle,
}: {
  model: Model;
  checked: boolean;
  asOf: Date;
  provider: string;
  pricingUrl?: string;
  onToggle: (id: string) => void;
}) {
  const rate = (field: 'input' | 'output') =>
    formatRateColumn(rateOn(model, field, asOf).value ?? model.pricing[field]);
  return (
    <div className={`model-row${checked ? ' is-checked' : ''}`}>
      <label className="model-row__main">
        <input type="checkbox" checked={checked} onChange={() => onToggle(model.id)} />
        <span className="model-row__name">{model.displayName}</span>
        <span className="visually-hidden">
          , {provider}, {rate('input')} in, {rate('output')} out per million tokens
        </span>
      </label>
      <span className="model-row__tags">
        <SpecialtyBadge model={model} />
        {rateOn(model, 'input', asOf).promo && <span className="badge badge--intro">INTRO PRICE</span>}
        {/* Status belongs where the choice is made, not only in the catalog
            table: picking a retired model by accident is an expensive mistake
            to discover later. */}
        {model.status !== 'current' && <span className="pill pill--status">{model.status}</span>}
        {model.provenance.stale && <span className="pill pill--status">unlisted</span>}
        {model.provenance.needsReview && (
          <ReviewBadge
            note={model.provenance.reviewNote}
            verifiedUrl={model.provenance.verifiedUrl ?? pricingUrl}
          />
        )}
        <span className="model-row__rate mono">
          <Rate model={model} field="input" asOf={asOf} column /> /{' '}
          <Rate model={model} field="output" asOf={asOf} column />
        </span>
      </span>
    </div>
  );
});
