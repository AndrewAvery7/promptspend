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
 *
 * A press can also straddle the change: down on the pre-drawn button, up on the
 * live one that has just taken its place. A browser sends no click for that, so
 * on a slow computer, where drawing the live page takes a moment, it was lost.
 * Mouse events only: for a finger the browser sends its own at the end of the
 * tap, all to the button there by then.
 */

/** The pre-drawn buttons this covers. Links work without scripts. */
const BUTTONS = '.header button, .hero button, .home-below button, .receipt-hero button';

interface EarlyClick {
  /** Position of the last button clicked among `BUTTONS`, or -1. */
  index: number;
  /** The same for a button pressed and not let go yet. */
  down: number;
  /** Called when that press ends, if the page went live during it. */
  late?: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    psEarlyClick?: EarlyClick;
  }
}

/** The part that runs with the HTML. Plain ES5: it is written to a file as it is, never compiled. */
export const EARLY_CLICKS_SCRIPT = `(function(){var s='${BUTTONS}',c={index:-1,down:-1},d=document,p=null;function at(e){return e.target&&e.target.closest?e.target.closest(s):null}function nth(b){return b?[].indexOf.call(d.querySelectorAll(s),b):-1}function press(e){p=at(e);c.down=nth(p)}function lift(e){var b=at(e);if(p&&b!==p&&nth(b)===c.down)c.index=c.down;c.down=-1;p=null;if(c.late)c.late()}function on(e){var b=at(e);if(b)c.index=nth(b)}d.addEventListener('mousedown',press,true);d.addEventListener('mouseup',lift,true);d.addEventListener('click',on,true);c.stop=function(){d.removeEventListener('mousedown',press,true);d.removeEventListener('mouseup',lift,true);d.removeEventListener('click',on,true)};window.psEarlyClick=c})();
`;

/** Repeat the remembered click on the live page. Once only; call it after the live buttons are drawn. */
export function replayEarlyClick(): void {
  const early = window.psEarlyClick;
  if (!early) return;
  if (early.down >= 0) {
    early.late = replayEarlyClick;
    return;
  }
  delete window.psEarlyClick;
  early.stop();
  if (early.index >= 0) document.querySelectorAll<HTMLElement>(BUTTONS)[early.index]?.click();
}
