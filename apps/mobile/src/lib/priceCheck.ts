import { formatClock, formatPastDay } from './format';

/** From this age on, prices carry a warning with their date wherever they are shown. */
export const PRICES_OLD_AFTER_MS = 24 * 60 * 60 * 1000;

/** The screens look at the clock once a minute, so a download can be a little newer than their now. */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

/** A download dated later than now is from a phone whose clock moved, so its age is unknown: old. */
export function arePricesOld(refreshedAt: Date, now = new Date()): boolean {
  const age = now.getTime() - refreshedAt.getTime();
  return !(age >= -CLOCK_SLACK_MS && age < PRICES_OLD_AFTER_MS);
}

/**
 * The day to print with prices over a day old, or null while they are newer.
 * `checkedOn` is the day PromptSpend last checked them, where the file says so.
 */
export function oldPricesDay(refreshedAt: Date, now: Date, checkedOn?: string | null): string | null {
  if (!arePricesOld(refreshedAt, now)) return null;
  const local = [refreshedAt.getFullYear(), refreshedAt.getMonth() + 1, refreshedAt.getDate()];
  return checkedOn ?? local.map((part) => String(part).padStart(2, '0')).join('-');
}

export const oldPricesLine = (day: string, now = new Date()): string =>
  `Prices last checked ${formatPastDay(day, now)}. Connect to update.`;

interface PriceCheckInput {
  refreshedAt: Date;
  /** Whether a newer download is on its way. */
  checking: boolean;
  /** Whether the last attempt to download failed. */
  failed: boolean;
  now: Date;
}

/** One short line saying when the prices on screen were downloaded. */
export function priceCheckLine({ checking, failed, now, refreshedAt }: PriceCheckInput): string {
  const from = `Prices from ${downloadTime(refreshedAt, now)}`;
  if (checking) return `${from} · checking…`;
  if (failed) return `${from} · could not check for newer ones`;
  if (now.getTime() - refreshedAt.getTime() < 2 * 60_000) return 'Checked just now';
  return `Checked at ${downloadTime(refreshedAt, now)}`;
}

function downloadTime(date: Date, now: Date): string {
  return formatClock(date, date.toDateString() !== now.toDateString());
}
