/**
 * The bill checker's page script: `/check-a-bill/`.
 *
 * It puts the checker in a sealed frame and never sees the bill itself.
 *
 * Why a frame: the measuring tags run on this page as on every other, and
 * hiding a box from Microsoft Clarity's recording is not enough. Clarity still
 * sends a short code worked out from what is in the box, and an amount can be
 * worked back from that code in seconds (found 2026-12-29).
 *
 * Why this frame: Clarity also records inside any frame it can open, so one of
 * our own pages in a frame would leak the same way. `sandbox` without
 * `allow-same-origin` gives the frame an origin of its own, and the browser then
 * refuses every script outside it. The frame's own policy lets it load our
 * script, styles and fonts and connect to nothing at all, so nothing inside can
 * send the bill either. It is written with `srcdoc` because the site tells
 * browsers never to frame a page of ours (`X-Frame-Options: DENY`).
 *
 * `tests/e2e/bill-privacy.spec.ts` holds the frame shut, and
 * `tests/browsers/real-tags.spec.ts` checks it with the real tags running.
 */
import frameScript from './bill-frame?worker&url';
import type { FromFrame, ToFrame } from '@/lib/usage/frame-messages';

/** Never add `allow-same-origin`. `allow-forms` is for Enter in a box: the policy stops a real submit. */
export const FRAME_SANDBOX = 'allow-scripts allow-forms';

const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

/** The settings the page's colors hang on: `data-theme`, `data-accent` and `data-canvas`. */
const lookOf = (doc: Document): Record<string, string> =>
  ({ ...doc.documentElement.dataset }) as Record<string, string>;

/** The frame's whole document. Its own script draws the form. */
export function frameDocument(doc: Document, origin: string, base: string, script: string): string {
  const assets = `${origin}${base}assets/`;
  const policy = `default-src 'none'; script-src ${assets}; style-src ${assets}; font-src ${assets}; base-uri 'none'; form-action 'none'`;
  const styles = [...doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
    .map((link) => link.href)
    .filter((href) => href.startsWith(assets))
    .map((href) => `<link rel="stylesheet" href="${escaped(href)}">`);
  const look = Object.entries(lookOf(doc)).map(([name, value]) => ` data-${name}="${escaped(value)}"`);
  return `<!doctype html><html lang="en"${look.join('')}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${escaped(policy)}"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bill checker</title>${styles.join('')}<script type="module" src="${escaped(origin + script)}"></script></head><body class="bc-doc" data-page="${escaped(origin)}"></body></html>`;
}

export function initBillCheck(doc: Document = document, win: Window = window): void {
  const place = doc.getElementById('bc-frame');
  const base = place?.dataset.base;
  if (!place || !base) return;

  const frame = doc.createElement('iframe');
  frame.setAttribute('sandbox', FRAME_SANDBOX);
  frame.title = 'Bill checker';
  frame.srcdoc = frameDocument(doc, win.location.origin, base, frameScript);

  // `*`, because a sealed frame has no address to name. Only public prices and colors are sent.
  const send = (message: ToFrame): void => frame.contentWindow?.postMessage(message, '*');

  const sendPrices = async (): Promise<void> => {
    let prices: string | null = null;
    try {
      const response = await fetch(`${base}data/pricing.json`, { cache: 'no-cache' });
      if (response.ok) prices = await response.text();
    } catch {
      // Offline, or blocked: the frame says so when somebody checks a bill.
    }
    send({ bill: 'prices', prices });
  };

  win.addEventListener('message', (event: MessageEvent<FromFrame>) => {
    if (event.source !== frame.contentWindow) return;
    const message = event.data;
    if (message.bill === 'prices?') {
      doc.getElementById('bc-needs-js')?.remove();
      send({ bill: 'look', look: lookOf(doc) });
      void sendPrices();
    } else if (message.bill === 'height' && Number.isFinite(message.height)) {
      frame.style.height = `${message.height}px`;
    }
  });
  new MutationObserver(() => send({ bill: 'look', look: lookOf(doc) })).observe(doc.documentElement, {
    attributes: true,
  });
  place.append(frame);
}

if (typeof document !== 'undefined') initBillCheck();
