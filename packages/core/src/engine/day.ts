/** Dates in words. Apart from `format.ts` so the header, which is on every page, carries only this. */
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
