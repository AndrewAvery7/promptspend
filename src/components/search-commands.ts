import type { Catalog } from '@/lib/pricing/catalog';
import type { Model } from '@/lib/pricing/types';
import { formatRateColumn } from '@/lib/engine/format';
import { rateOn } from '@/lib/pricing/promo';
import { newestFirst } from '@/lib/select/popular-models';
import { modelSlug } from '@/lib/seo/slug';
import { NAV_LABELS } from '@/lib/links';
import { ACCENTS, type useAppearance } from '@/state/useAppearance';
import type { ViewId } from './Header';

/** A row that goes somewhere or changes a setting. */
export interface Action {
  id: string;
  label: string;
  kind: string;
  run: () => void;
}

/** A model row: its price is on it, so many questions end in the search box. */
export interface ModelResult {
  id: string;
  model: Model;
  provider: string;
  price: string;
  /** Its price page, or null for an alias or a row its source dropped, which have none. */
  path: string | null;
}

const VIEW_IDS: readonly ViewId[] = ['estimate', 'compare', 'learn', 'data'];

export interface SearchContext {
  appearance: ReturnType<typeof useAppearance>;
  onView: (view: ViewId) => void;
  onTour: () => void;
  tourActive?: boolean;
  /** The calculator only: elsewhere there is no estimate to clear. */
  onReset?: () => void;
  /** Opens a page of the site, given its path from the base. */
  open: (path: string) => void;
}

/** Everything the search offers apart from models: the same list on every page. */
export function siteActions({
  appearance,
  onView,
  onTour,
  tourActive,
  onReset,
  open,
}: SearchContext): Action[] {
  const page = (id: string, label: string, path: string): Action => ({
    id,
    label,
    kind: 'page',
    run: () => open(path),
  });
  return [
    ...VIEW_IDS.map((id) => ({
      id: `view-${id}`,
      label: `Go to ${NAV_LABELS[id]}`,
      kind: 'view',
      run: () => onView(id),
    })),
    page('models', 'Every model, by price', 'models/'),
    page('free-tiers', 'Compare free tiers: which providers let you start free', 'free-tiers/'),
    page('receipt', `Open ${NAV_LABELS.receipt}`, 'receipt/'),
    page('providers', 'Prices by provider', 'providers/'),
    page('compare-pages', 'Head-to-head comparisons', 'compare/'),
    page('apps', 'Get the iPhone and Android apps', 'app/'),
    {
      id: 'tour',
      label: tourActive ? 'Stop the guided tour' : 'Start the guided tour',
      kind: 'tour',
      run: onTour,
    },
    {
      id: 'theme',
      label: appearance.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode',
      kind: 'theme',
      run: appearance.toggleTheme,
    },
    ...(onReset ? [{ id: 'reset', label: 'Reset the scenario', kind: 'scenario', run: onReset }] : []),
    {
      id: 'canvas-cool',
      label: 'Canvas: cool paper',
      kind: 'color',
      run: () => appearance.setCanvas('cool'),
    },
    {
      id: 'canvas-warm',
      label: 'Canvas: warm cream',
      kind: 'color',
      run: () => appearance.setCanvas('warm'),
    },
    ...ACCENTS.map((accent) => ({
      id: `accent-${accent.id}`,
      label: `Accent: ${accent.label}`,
      kind: 'color',
      run: () => appearance.setAccent(accent.id),
    })),
  ];
}

/** Every model that can be added, newest first. */
export function modelResults(catalog: Catalog, asOf: Date): ModelResult[] {
  const rate = (model: Model, field: 'input' | 'output') =>
    formatRateColumn(rateOn(model, field, asOf).value ?? model.pricing[field]);
  return [...catalog.selectableModels].sort(newestFirst).map((model) => ({
    id: `model-${model.id}`,
    model,
    provider: catalog.providerName(model),
    price: `${rate(model, 'input')} in · ${rate(model, 'output')} out`,
    path: !model.aliasOf && model.provenance.stale !== true ? `models/${modelSlug(model.id)}/` : null,
  }));
}

export function matches(needle: string, ...words: string[]): boolean {
  return words.join(' ').toLowerCase().includes(needle);
}
