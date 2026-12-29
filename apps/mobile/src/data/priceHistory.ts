import { isPriceHistory, type PriceHistory } from '@promptspend/core/pricing/history';

const HISTORY_URL = 'https://promptspend.com/data/price-history.json';
export const PRICE_HISTORY_TIMEOUT_MS = 8_000;

let kept: Promise<PriceHistory> | null = null;

/**
 * The website's price history, fetched the first time someone opens a model's
 * details and kept until the app closes. A failed try is forgotten, so the
 * next opening asks again.
 */
export function loadPriceHistory(fetcher: typeof fetch = fetch): Promise<PriceHistory> {
  kept ??= download(fetcher).catch((error: unknown) => {
    kept = null;
    throw error;
  });
  return kept;
}

export function forgetPriceHistoryForTests(): void {
  kept = null;
}

async function download(fetcher: typeof fetch): Promise<PriceHistory> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PRICE_HISTORY_TIMEOUT_MS);
  try {
    const response = await fetcher(HISTORY_URL, { signal: controller.signal });
    if (!response.ok) throw new Error(`Price history answered ${response.status}`);
    const value: unknown = await response.json();
    if (!isPriceHistory(value)) throw new Error('Not a price history');
    return value;
  } finally {
    clearTimeout(timer);
  }
}
