/**
 * How an image or video page says its model is going, or gone.
 *
 * A vendor announces a shutdown months ahead. "Shut down on Mar 15, 2027" read
 * in December says the model is already dead, so the tense follows the day.
 * The shutdown day itself still counts as ahead: vendors name no hour.
 */
const ahead = (shutdownDate: string | undefined, today: string): boolean =>
  shutdownDate !== undefined && shutdownDate >= today;

/** For the status row. */
export function retirementStatus(shutdownDate: string | undefined, today: string): string {
  return ahead(shutdownDate, today) ? 'Being retired by its vendor' : 'Retired by its vendor';
}

/** For the note under the heading. Dates are YYYY-MM-DD; the page writes them out. */
export function retirementSentence(shutdownDate: string | undefined, today: string): string {
  if (!shutdownDate) return 'Retired by its vendor. Its prices are kept for reference.';
  return ahead(shutdownDate, today)
    ? `Being retired by its vendor: shuts down on ${shutdownDate}. Its prices apply until then.`
    : `Retired by its vendor: shut down on ${shutdownDate}. Its prices are kept for reference.`;
}
