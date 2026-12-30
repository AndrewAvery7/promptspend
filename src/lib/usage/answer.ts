/** One bill check: the usage as text in, words and tables out. Sends and fetches nothing itself. */
import type { Catalog } from '../pricing/catalog';
import { parseUsage, UsageError } from './parse';
import { billReport, type BillAnswers, type BillReport } from './report';

export interface BillRequest extends BillAnswers {
  usage: string;
}

export type BillReply = { report: BillReport } | { problem: string };

export async function answer(
  { usage, ...answers }: BillRequest,
  prices: () => Promise<Catalog>,
): Promise<BillReply> {
  try {
    // Read before the prices are asked for: a mistake in the file is worth saying offline.
    const parsed = parseUsage(usage);
    return { report: billReport(await prices(), parsed, answers) };
  } catch (error) {
    return {
      problem:
        error instanceof UsageError
          ? error.message
          : 'The prices could not be loaded. Check your connection and try again.',
    };
  }
}
