/**
 * Display formatting. Rounding happens here and nowhere else — the engine
 * always hands over full-precision values.
 */

/**
 * Money with precision that scales to magnitude: a fraction of a cent still
 * reads as a number rather than "$0.00", and a five-figure line item does not
 * drown in decimals.
 */
export function formatMoney(dollars: number): string {
  if (!Number.isFinite(dollars)) return '—';
  const sign = dollars < 0 ? '-' : '';
  const value = Math.abs(dollars);

  // Decided on the rounded figure, or $999.60 prints as "$1000", with no comma.
  if (Math.round(value) >= 1000) return `${sign}$${Math.round(value).toLocaleString('en-US')}`;
  if (value >= 100) return `${sign}$${value.toFixed(0)}`;
  if (value >= 1) return `${sign}$${value.toFixed(2)}`;
  if (value >= 0.01) return `${sign}$${value.toFixed(3)}`;
  if (value === 0) return '$0';
  // Two significant digits, written out: `toPrecision` turns to "7.0e-7" below
  // a millionth of a dollar.
  const decimals = Math.min(20, 1 - Math.floor(Math.log10(value)));
  return `${sign}$${value.toFixed(decimals)}`;
}

export function formatTokens(tokens: number): string {
  if (!Number.isFinite(tokens)) return '—';
  const value = Math.round(tokens);
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M tok`;
  if (value >= 1000) {
    const thousands = value / 1000;
    return `${thousands.toFixed(value % 1000 === 0 ? 0 : 1)}k tok`;
  }
  return `${value} tok`;
}

export function formatCount(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * `2026-12-31` as `Dec 31, 2026`. Read from the text rather than through
 * `Date`, so it cannot slip a day for a reader west of UTC; anything that is
 * not a calendar date is returned as it came.
 */
export function formatDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  return year && name && day ? `${name} ${day}, ${year}` : iso;
}

/** "Dec 28", where the year is plain from its surroundings. */
export function formatShortDay(iso: string): string {
  return formatDay(iso).replace(/, \d{4}$/, '');
}

/** Fractions in, percent out. `0.98` -> `98%`. */
export function formatPercent(fraction: number, digits = 0): string {
  if (!Number.isFinite(fraction)) return '—';
  return `${(fraction * 100).toFixed(digits)}%`;
}

/**
 * A published rate at the precision it was published. Three decimals was not
 * enough: DeepSeek's $0.0036 cached rate read $0.004, 11% high. Six only trims
 * the noise a computed rate carries (0.30000000000000004).
 */
export function formatRate(dollarsPerMillion: number): string {
  return `$${Number(dollarsPerMillion.toFixed(6))}`;
}

/** The same figure with at least two decimals, for a column of rates that has to line up. */
export function formatRateColumn(dollarsPerMillion: number): string {
  const [whole, decimals = ''] = formatRate(dollarsPerMillion).split('.');
  return `${whole}.${decimals.padEnd(2, '0')}`;
}

/**
 * A catalog price exactly as recorded, for places that quote a list price
 * rather than work one out: `$1.25`, `$0.50`, `$0.035`, `$10`.
 *
 * `toFixed(2)` turned a $0.035 rate into $0.04 on the embeddable badge, 14%
 * off, in other people's READMEs. A whole number stays whole; anything else
 * gets at least two decimals and as many more as it needs.
 */
export function formatListPrice(dollarsPerMillion: number): string {
  // Twelve places is far finer than any price and drops binary noise (0.1 + 0.2).
  const exact = dollarsPerMillion.toFixed(12).replace(/0+$/, '');
  const decimals = exact.length - exact.indexOf('.') - 1;
  return `$${decimals === 0 ? exact.slice(0, -1) : dollarsPerMillion.toFixed(Math.max(2, decimals))}`;
}

export function formatContext(tokens: number): string {
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number(millions.toFixed(millions < 10 ? 2 : 0))}M`;
  }
  return `${Math.round(tokens / 1000)}K`;
}

/** Render the `**bold**` / `*italic*` spans used in insight strings. */
export function renderEmphasis(text: string): { text: string; emphasis: 'none' | 'strong' | 'em' }[] {
  const parts: { text: string; emphasis: 'none' | 'strong' | 'em' }[] = [];
  const pattern = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), emphasis: 'none' });
    }
    if (match[1] !== undefined) parts.push({ text: match[1], emphasis: 'strong' });
    else if (match[2] !== undefined) parts.push({ text: match[2], emphasis: 'em' });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push({ text: text.slice(lastIndex), emphasis: 'none' });
  return parts;
}
