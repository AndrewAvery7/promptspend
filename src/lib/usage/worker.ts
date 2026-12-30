/**
 * The bill check itself, in a worker: a year's export can be many megabytes,
 * and reading it must not freeze the page. It also keeps the price list and
 * the sums out of every other page's download.
 *
 * It fetches the prices from this site and sends nothing.
 */
import { loadCatalog, type Catalog } from '../pricing/catalog';
import { parseUsage, UsageError } from './parse';
import { billReport, type BillAnswers, type BillReport } from './report';

export interface BillRequest extends BillAnswers {
  usage: string;
  /** Address of the price list. */
  prices: string;
}

export type BillReply = { report: BillReport } | { problem: string };

let catalog: Promise<Catalog> | undefined;

export async function answer({ usage, prices, ...answers }: BillRequest): Promise<BillReply> {
  try {
    // Read before anything is fetched: a mistake in the file is worth saying offline.
    const parsed = parseUsage(usage);
    catalog ??= loadCatalog(prices);
    catalog.catch(() => (catalog = undefined));
    return { report: billReport(await catalog, parsed, answers) };
  } catch (error) {
    return {
      problem:
        error instanceof UsageError
          ? error.message
          : 'The prices could not be loaded. Check your connection and try again.',
    };
  }
}

// Only in a worker: a test imports `answer` with a window around.
if (typeof document === 'undefined')
  self.onmessage = (event: MessageEvent<BillRequest>) => void answer(event.data).then((r) => postMessage(r));
