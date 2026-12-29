/**
 * Small wording helpers shared by the Images and Video sections. Nothing here
 * knows about a price or a catalog, so either section can use it without
 * reaching the other's prices (the no-mixing tests hold that line).
 */

import { formatDate } from './format';

/** "2026-12-19" as "Dec 19, 2026", read as a calendar day (no time zone shift). */
export function formatCheckDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  return formatDate(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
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
