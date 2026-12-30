/**
 * Clicks made before the page is live.
 *
 * The build draws the header (and the homepage's hero and the blocks under its
 * calculator) into the HTML, so its
 * buttons are on screen before the code behind them has arrived. A click in
 * that gap used to vanish: the homepage's lasts until the price list has
 * downloaded, and session recordings showed people clicking for nothing.
 *
 * So a few lines run with the HTML and remember the last such click, and the
 * live header repeats it once it is drawn. They remember the button's position,
 * not its name: both headers come from the same component, but a name can differ
 * between them ("Switch to dark mode" is drawn for everyone, and a dark-mode
 * visitor's live button says "light").
 */

/** The pre-drawn buttons this covers. Links work without scripts. */
const BUTTONS = '.header button, .hero button, .home-below button, .receipt-hero button';

interface EarlyClick {
  /** Position of the last button clicked among `BUTTONS`, or -1. */
  index: number;
  stop: () => void;
}

declare global {
  interface Window {
    psEarlyClick?: EarlyClick;
  }
}

/** The part that runs with the HTML. Plain ES5: it is written to a file as it is, never compiled. */
export const EARLY_CLICKS_SCRIPT = `(function(){var s='${BUTTONS}',c={index:-1};function on(e){var b=e.target&&e.target.closest&&e.target.closest(s);if(b)c.index=[].indexOf.call(document.querySelectorAll(s),b)}document.addEventListener('click',on,true);c.stop=function(){document.removeEventListener('click',on,true)};window.psEarlyClick=c})();
`;

/** Repeat the remembered click on the live page. Once only; call it after the live buttons are drawn. */
export function replayEarlyClick(): void {
  const early = window.psEarlyClick;
  if (!early) return;
  delete window.psEarlyClick;
  early.stop();
  if (early.index >= 0) document.querySelectorAll<HTMLElement>(BUTTONS)[early.index]?.click();
}
