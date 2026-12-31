/** Rounds the rows of a table so that, as printed, they add up to the total printed with them. */
import { formatMoney } from '../engine/format';

/** One row's amount as it is printed. */
export interface PrintedAmount {
  text: string;
  /** The figure in `text`; 0 when it says "under". */
  value: number;
}

/**
 * `parts` are the exact amounts and `total` their exact sum. The total prints as
 * it does everywhere else, and the rows print to the same unit: whole dollars
 * under "$6,539", cents under "$28.82".
 *
 * Rounded one by one, rows can miss the total by a unit or more. So each is
 * rounded down, and the units still missing go one each to the rows that lost
 * the most (the largest-remainder method). On a tie the earlier row gets it, so
 * the same table always prints the same way. No row is a whole unit from its
 * exact amount, and a row that is exactly zero stays zero.
 *
 * A row that cost something and comes to no whole unit says "under $1", because
 * "$0" would say it was free.
 */
export function amountsThatAddUp(parts: readonly number[], total: number): PrintedAmount[] {
  const printedTotal = printedValue(total);
  const decimals = formatMoney(total).split('.')[1]?.length ?? 0;
  const scale = 10 ** decimals;
  const units = parts.map((part) => Math.floor(part * scale));
  const lost = parts.map((part, at) => part * scale - units[at]!);
  const missing = Math.round(printedTotal * scale) - units.reduce((sum, count) => sum + count, 0);
  const order = parts.map((_, at) => at).sort((a, b) => lost[b]! - lost[a]! || a - b);
  for (const at of order.slice(0, Math.max(0, missing))) units[at]! += 1;

  const write = (count: number): string =>
    `$${(count / scale).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  return parts.map((part, at) => {
    const count = units[at]!;
    if (count > 0) return { text: write(count), value: count / scale };
    return { text: part > 0 ? `under ${write(1)}` : '$0', value: 0 };
  });
}

/** The number a reader sees when an amount is printed. */
export const printedValue = (dollars: number): number => Number(formatMoney(dollars).replace(/[$,]/g, ''));
