/**
 * The moving price tape's Pause button, on every page that carries the tape.
 *
 * Plain DOM rather than state in `Ticker`, because the generated pages have the
 * tape as HTML drawn at build time and no component behind it. The button is
 * hidden until this runs, so nobody meets one that does nothing.
 */
const KEY = 'ps.ticker';
/** Seconds for one full pass; the same number is in header.css. */
const PASS_SECONDS = 60;

export function wireTicker(strip: HTMLElement | null): void {
  const track = strip?.querySelector<HTMLElement>('.ticker__track');
  const lane = track?.querySelector<HTMLElement>('.ticker__lane');
  const button = strip?.querySelector('button');
  if (!strip || !track || !lane || !button) return;

  // Someone who asked for no motion has nothing to pause: the tape stands still
  // and is scrolled by hand (header.css).
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let paused = still || read() === 'paused';

  const show = () => {
    strip.classList.toggle('ticker--paused', paused);
    button.setAttribute('aria-label', paused ? 'Play the price ticker' : 'Pause the price ticker');
    // Reachable by keyboard only while there is something to scroll.
    if (paused) track.tabIndex = 0;
    else track.removeAttribute('tabindex');
  };

  button.hidden = still;
  button.onclick = () => {
    // It stops where it is, and carries on from where it was left.
    const moved = track.getBoundingClientRect().left - lane.getBoundingClientRect().left;
    paused = !paused;
    show();
    if (paused) track.scrollLeft = moved;
    else {
      lane.style.animationDelay = `${(-PASS_SECONDS * moved) / (lane.scrollWidth / 2 || 1)}s`;
      track.scrollLeft = 0;
    }
    try {
      if (paused) localStorage.setItem(KEY, 'paused');
      else localStorage.removeItem(KEY);
    } catch {
      /* private mode: the choice lasts for this page */
    }
  };
  show();
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
