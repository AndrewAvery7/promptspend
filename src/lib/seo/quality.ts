/**
 * Quality, speed and what a finished task costs, beside the price.
 *
 * Built against invented figures and switched off. The best public measurements
 * belong to Artificial Analysis, whose terms (read 2026-12-29) allow a table of
 * them only with written permission. To switch it on: get that permission, put
 * the real rows in `data/quality.json` with their source and date, point
 * `guide-pages.ts` at that file, and set the flag. A file still marked as a
 * sample is refused either way.
 */
import { effectivePricing } from '../engine/cost';
import { formatDay, formatMoney } from '../engine/format';
import type { Model, PricingCatalog } from '../pricing/types';
import { escapeHtml } from './render';

export const PUBLISH_QUALITY: boolean = false;

export interface QualityList {
  sample?: boolean;
  source: { name: string; url: string; readOn: string };
  rows: {
    modelId: string;
    quality: number;
    tokensPerSecond: number;
    /** Tokens one task of the test read and wrote. */
    taskInput: number;
    taskOutput: number;
  }[];
}

/** What one task costs at today's list price, with nothing read from a cache. */
export function costPerTask(
  model: Model,
  row: { taskInput: number; taskOutput: number },
  asOf: Date,
): number {
  const { input, output } = effectivePricing(model.pricing, asOf);
  return (row.taskInput * input + row.taskOutput * output) / 1_000_000;
}

export function qualityHtml(
  list: QualityList,
  catalog: PricingCatalog,
  asOf: Date,
  published: boolean = PUBLISH_QUALITY,
): string {
  if (!published) return '';
  if (list.sample) throw new Error('quality: these are sample figures and cannot be published');
  const models = new Map(catalog.models.map((model) => [model.id, model]));
  const rows = list.rows
    .flatMap((row) => {
      const model = models.get(row.modelId);
      return model?.status === 'current' ? [{ row, model, cost: costPerTask(model, row, asOf) }] : [];
    })
    .sort((a, b) => b.row.quality - a.row.quality);
  return `
        <h2 id="quality">Quality and speed beside the price</h2>
        <div class="tablewrap" tabindex="0">
          <table>
            <caption class="cap">Measured by <a href="${escapeHtml(list.source.url)}" rel="nofollow noopener">${escapeHtml(list.source.name)}</a>, read ${escapeHtml(formatDay(list.source.readOn))}. Costs use today&rsquo;s list prices</caption>
            <thead><tr><th scope="col">Model</th><th scope="col" class="num">Quality</th><th scope="col" class="num">Tokens a second</th><th scope="col" class="num">Cost per task</th></tr></thead>
            <tbody>
${rows
  .map(
    ({ row, model, cost }) =>
      `              <tr><td>${escapeHtml(model.displayName)}</td><td class="num">${row.quality}</td><td class="num">${row.tokensPerSecond}</td><td class="num">${escapeHtml(formatMoney(cost))}</td></tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>`;
}
