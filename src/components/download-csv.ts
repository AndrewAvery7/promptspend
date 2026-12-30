import { estimateCsv } from '@/lib/engine/estimate-csv';
import type { Catalog } from '@/lib/pricing/catalog';
import type { useEstimator } from '@/state/useEstimator';

/** Saves the estimate on screen as a CSV file. */
export function downloadCsv(estimator: ReturnType<typeof useEstimator>, catalog: Catalog): void {
  const csv = estimateCsv({
    rows: estimator.rows,
    catalog,
    scenario: estimator.scenario,
    tokensFor: estimator.tokensForModel,
    pageUrl: `${window.location.origin}${window.location.pathname}`,
    now: new Date(),
  });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'promptspend-estimate.csv';
  link.click();
  URL.revokeObjectURL(url);
}
