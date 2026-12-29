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
  const sameDay = date.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat('en-US', {
    ...(sameDay ? {} : { month: 'short', day: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}
