import * as core from '@promptspend/core/engine/format';

/**
 * Every number and date on screen. Separators and dates follow the phone's
 * region; prices are always U.S. dollars and use the shared rounding rules, so
 * the app and the website never differ by more than a comma.
 *
 * Text that leaves the phone (shared estimates, receipts, CSV files) stays in
 * U.S. style, because whoever reads it may be anywhere.
 */
let region: string | undefined;
let separators: { decimal: string; group: string } | null = null;

/** Tests only: act as a phone set to another region. */
export function setRegionForTests(next?: string) {
  region = next;
  separators = null;
}

/** A phone set to "C" or "POSIX" (some test machines are) has no separators of its own. */
function locale(): string | undefined {
  if (region) return region;
  return /posix/i.test(new Intl.NumberFormat().resolvedOptions().locale) ? 'en-US' : undefined;
}

/**
 * The separator in a number written only with ones: the first character that is
 * not a one, in any script. `formatToParts` would say it directly, but React
 * Native does not have it on the iPhone.
 */
function mark(ones: number): string | undefined {
  const [one, ...rest] = new Intl.NumberFormat(locale()).format(ones);
  return rest.find((character) => character !== one);
}

function marks(): { decimal: string; group: string } {
  separators ??= { decimal: mark(1.1) ?? '.', group: mark(1111111) ?? ',' };
  return separators;
}

/** Swaps the separators in an already rounded U.S. figure. */
export function regional(text: string): string {
  const { decimal, group } = marks();
  return decimal === '.' && group === ','
    ? text
    : text.replace(/[.,]/g, (mark) => (mark === '.' ? decimal : group));
}

export const decimalSeparator = (): string => marks().decimal;
export const groupSeparator = (): string => marks().group;
export const formatMoney = (dollars: number): string => regional(core.formatMoney(dollars));
/** The gap between two amounts as printed, so it adds up for whoever subtracts them. */
export const formatGap = (left: number, right: number): string => regional(core.formatGap(left, right));
export const formatRate = (perMillion: number): string => regional(core.formatRate(perMillion));
/** At least two decimals, for prices read down a list. */
export const formatRateColumn = (perMillion: number): string => regional(core.formatRateColumn(perMillion));
export const formatPercent = (fraction: number, digits = 0): string =>
  regional(core.formatPercent(fraction, digits));
export const formatContext = (tokens: number): string => regional(core.formatContext(tokens));
export const formatCount = (value: number): string => regional(core.formatCount(value));

/** Keeps decimals, for limits such as 0.1. */
export const formatNumber = (value: number): string =>
  regional(value.toLocaleString('en-US', { maximumFractionDigits: 6 }));

/** "Dec 27" for a calendar day such as 2026-12-27, whatever the time zone. */
export function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return formatShortDate(new Date(year, month - 1, day));
}

/** The same, with its year when that is not this one. */
export function formatPastDay(isoDate: string, now = new Date()): string {
  if (isoDate.startsWith(`${now.getFullYear()}-`)) return formatDay(isoDate);
  const [year, month, day] = isoDate.split('-').map(Number);
  return year && month && day ? formatDate(new Date(year, month - 1, day)) : isoDate;
}

/** "Dec 27", for a day in the current year. */
export const formatShortDate = (date: Date): string =>
  new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(date);

export const formatDate = (date: Date): string =>
  new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' }).format(date);

export const formatDateTime = (date: Date): string =>
  new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(date);

/** "9:12 AM", or "Dec 27, 9:12 AM" on another day. */
export const formatClock = (date: Date, withDay: boolean): string =>
  new Intl.DateTimeFormat(locale(), {
    ...(withDay ? { day: 'numeric', month: 'short' } : {}),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
