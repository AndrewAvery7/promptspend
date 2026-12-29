/**
 * The image estimator's script: the optional half of the estimator on the
 * image pages (`imageEstimator()` in src/lib/seo/image-pages.ts).
 *
 * The page already carries the estimator with its default answer. This file
 * reads the image catalog from this site (`/data/images.json`, named on the
 * section's `data-catalog`) and redraws the table whenever an input changes.
 * It sends nothing anywhere and stores nothing.
 */
import { fillModelMenus } from './model-menus';
import {
  ESTIMATOR_QUALITIES,
  ESTIMATOR_SIZES,
  estimateImages,
  formatImagePrice,
  looksLikeImageCatalog,
  type EstimateInput,
  type EstimateRow,
  type EstimatorQuality,
  type EstimatorSize,
} from '@/lib/images/estimate';
import type { ImageCatalog } from '@/lib/images/types';

/** The inputs as the form holds them, made safe: a blank or negative count is zero. */
export function readInputs(values: {
  count: string;
  size: string;
  quality: string;
  refs: string;
}): EstimateInput {
  const whole = (raw: string, max: number) => {
    const n = Math.floor(Number(raw));
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
  };
  return {
    imagesPerMonth: whole(values.count, 100_000_000),
    size: (ESTIMATOR_SIZES as readonly string[]).includes(values.size)
      ? (values.size as EstimatorSize)
      : '1K',
    quality: (ESTIMATOR_QUALITIES as readonly string[]).includes(values.quality)
      ? (values.quality as EstimatorQuality)
      : 'standard',
    inputImagesPerImage: whole(values.refs, 16),
  };
}

function cell(text: string, className?: string): HTMLTableCellElement {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.setAttribute('role', 'cell');
  td.textContent = text;
  return td;
}

/** One table row, built from text nodes only: nothing from the catalog is parsed as markup. */
export function rowElement(row: EstimateRow, modelHref: string): HTMLTableRowElement {
  const tr = document.createElement('tr');
  // The roles and classes the page's own rows carry (src/lib/seo/price-cards.ts).
  tr.setAttribute('role', 'row');
  tr.dataset.model = row.model.id;
  const name = cell('', 'r-name');
  const link = document.createElement('a');
  link.href = modelHref;
  link.textContent = row.model.displayName;
  name.append(link);
  tr.append(
    name,
    cell(row.offered ? formatImagePrice(row.perImage + row.inputPerImage) : '—', 'num r-in r-each'),
    cell(row.offered ? formatImagePrice(row.perMonth) : '—', 'num r-main r-month'),
    cell(row.offered ? formatImagePrice(row.perYear) : '—', 'num r-out r-year'),
    cell(row.notes.join('; '), 'muted small r-note'),
  );
  return tr;
}

/** Connects one estimator section to the catalog; exported for its tests. */
export function wire(section: HTMLElement, catalog: ImageCatalog, base: string): void {
  const q = <T extends Element>(selector: string) => section.querySelector<T>(selector);
  const count = q<HTMLInputElement>('.ie-count');
  const size = q<HTMLSelectElement>('.ie-size');
  const quality = q<HTMLSelectElement>('.ie-quality');
  const refs = q<HTMLInputElement>('.ie-refs');
  const body = q<HTMLTableSectionElement>('.ie-table tbody');
  const slots = [...section.querySelectorAll<HTMLSelectElement>('.ie-model')];
  fillModelMenus(slots);
  if (!count || !size || !quality || !refs || !body) return;
  const byId = new Map(catalog.models.map((m) => [m.id, m]));
  const redraw = () => {
    const input = readInputs({
      count: count.value,
      size: size.value,
      quality: quality.value,
      refs: refs.value,
    });
    const chosen = [...new Set(slots.map((s) => s.value).filter(Boolean))]
      .map((id) => byId.get(id))
      .filter((m) => m !== undefined);
    body.replaceChildren(
      ...estimateImages(chosen, input).map((row) => rowElement(row, `${base}images/${row.model.id}/`)),
    );
  };
  for (const control of [count, size, quality, refs, ...slots]) {
    control.addEventListener('input', redraw);
    control.addEventListener('change', redraw);
  }
  section.querySelector('.ie-needs-js')?.setAttribute('hidden', '');
  redraw();
}

async function start(): Promise<void> {
  const sections = [...document.querySelectorAll<HTMLElement>('section.ie[data-catalog]')];
  if (sections.length === 0) return;
  const url = sections[0]!.dataset.catalog!;
  const base = url.replace(/data\/images\.json$/, '');
  const response = await fetch(url);
  if (!response.ok) return;
  const raw: unknown = await response.json();
  if (!looksLikeImageCatalog(raw)) return;
  for (const section of sections) wire(section, raw, base);
}

if (typeof document !== 'undefined') {
  start().catch(() => {
    /* the default figures drawn into the page stay */
  });
}
