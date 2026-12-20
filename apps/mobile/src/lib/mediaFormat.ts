/**
 * Small wording helpers shared by the Images and Video sections. Nothing here
 * knows about a price or a catalog, so either section can use it without
 * reaching the other's prices (the no-mixing tests hold that line).
 */

/** "2026-12-19" as "Dec 19, 2026", read as a calendar day (no time zone shift). */
export function formatCheckDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[Number(match[2]) - 1];
  return month ? `${month} ${Number(match[3])}, ${match[1]}` : day;
}

/** A whole number from a form field, clamped; blank or negative is zero. */
export function wholeNumber(raw: number, max: number): number {
  return Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), max) : 0;
}

/** The page's host, e.g. "openai.com": a whole address can be too long for a phone line. */
export function sourceHost(url: string): string {
  const match = /^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(url);
  return match?.[1] ?? url;
}
