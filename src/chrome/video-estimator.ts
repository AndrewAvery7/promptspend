/**
 * The video estimator's script: the optional half of the estimator on the
 * video pages (`videoEstimator()` in src/lib/seo/video-pages.ts).
 *
 * The page already carries the estimator with its default answer. This file
 * reads the video catalog from this site (`/data/video.json`, named on the
 * section's `data-catalog`) and redraws the table whenever an input changes.
 * It sends nothing anywhere and stores nothing.
 */
import { fillModelMenus } from './model-menus';
import {
  ESTIMATOR_RESOLUTIONS,
  ESTIMATOR_SOUND,
  estimateVideo,
  formatVideoPrice,
  looksLikeVideoCatalog,
  type EstimateInput,
  type EstimateRow,
  type EstimatorResolution,
  type EstimatorSound,
} from '@/lib/video/estimate';
import type { VideoCatalog } from '@/lib/video/types';

/** The inputs as the form holds them, made safe: a blank or negative count is zero. */
export function readInputs(values: {
  clips: string;
  seconds: string;
  resolution: string;
  sound: string;
  input: string;
}): EstimateInput {
  const whole = (raw: string, max: number) => {
    const n = Math.floor(Number(raw));
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
  };
  return {
    clipsPerMonth: whole(values.clips, 10_000_000),
    secondsPerClip: whole(values.seconds, 600),
    resolution: (ESTIMATOR_RESOLUTIONS as readonly string[]).includes(values.resolution)
      ? (values.resolution as EstimatorResolution)
      : '720p',
    sound: (ESTIMATOR_SOUND as readonly string[]).includes(values.sound)
      ? (values.sound as EstimatorSound)
      : 'on',
    inputSecondsPerClip: whole(values.input, 600),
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
    cell(row.offered ? formatVideoPrice(row.perSecond) : '—', 'num r-in r-second'),
    cell(row.offered ? formatVideoPrice(row.perClip) : '—', 'num r-out r-clip'),
    cell(row.offered ? formatVideoPrice(row.perMonth) : '—', 'num r-main r-month'),
    cell(row.notes.join('; '), 'muted small r-note'),
  );
  return tr;
}

/** Connects one estimator section to the catalog; exported for its tests. */
export function wire(section: HTMLElement, catalog: VideoCatalog, base: string): void {
  const q = <T extends Element>(selector: string) => section.querySelector<T>(selector);
  const clips = q<HTMLInputElement>('.ve-clips');
  const seconds = q<HTMLInputElement>('.ve-seconds');
  const resolution = q<HTMLSelectElement>('.ve-resolution');
  const sound = q<HTMLSelectElement>('.ve-sound');
  const input = q<HTMLInputElement>('.ve-input');
  const body = q<HTMLTableSectionElement>('.ve-table tbody');
  const slots = [...section.querySelectorAll<HTMLSelectElement>('.ve-model')];
  fillModelMenus(slots);
  if (!clips || !seconds || !resolution || !sound || !input || !body) return;
  const byId = new Map(catalog.models.map((m) => [m.id, m]));
  const redraw = () => {
    const values = readInputs({
      clips: clips.value,
      seconds: seconds.value,
      resolution: resolution.value,
      sound: sound.value,
      input: input.value,
    });
    const chosen = [...new Set(slots.map((s) => s.value).filter(Boolean))]
      .map((id) => byId.get(id))
      .filter((m) => m !== undefined);
    body.replaceChildren(
      ...estimateVideo(chosen, values).map((row) => rowElement(row, `${base}video/${row.model.id}/`)),
    );
  };
  for (const control of [clips, seconds, resolution, sound, input, ...slots]) {
    control.addEventListener('input', redraw);
    control.addEventListener('change', redraw);
  }
  section.querySelector('.ve-needs-js')?.setAttribute('hidden', '');
  redraw();
}

async function start(): Promise<void> {
  const sections = [...document.querySelectorAll<HTMLElement>('section.ve[data-catalog]')];
  if (sections.length === 0) return;
  const url = sections[0]!.dataset.catalog!;
  const base = url.replace(/data\/video\.json$/, '');
  const response = await fetch(url);
  if (!response.ok) return;
  const raw: unknown = await response.json();
  if (!looksLikeVideoCatalog(raw)) return;
  for (const section of sections) wire(section, raw, base);
}

if (typeof document !== 'undefined') {
  start().catch(() => {
    /* the default figures drawn into the page stay */
  });
}
