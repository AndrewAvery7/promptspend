import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteHeader, type SiteHeaderProps } from '@/components/SiteHeader';
import { useAppearance } from '@/state/useAppearance';
import { replayEarlyClick } from '@/lib/early-clicks';
import { wireTicker } from '@/lib/ticker-pause';
import { startAnalytics } from '@/lib/analytics/notice';
import { startAhrefsAnalytics } from '@/lib/analytics/ahrefs';
import { startAdPixels } from '@/lib/analytics/ad-pixels';
import { startClarity } from '@/lib/analytics/clarity';
import '@/styles/fonts.css';
import '@/styles/tokens.css';
import '@/styles/header.css';

/**
 * Brings the calculator's header to life on the generated pages.
 *
 * Those pages ship with the header already in their HTML - drawn at build time
 * from the same `Header` component, so a visitor without scripts, a crawler and
 * a screen reader all get it. This file is the optional half: it replaces that
 * markup with the live component, which adds the search palette, the accent and
 * canvas picker, the dark-mode switch and the Guided tour link, and keeps the
 * choices in the same three storage keys the calculator uses, so a theme picked
 * on one page is the theme on all of them.
 *
 * What the page needs to know travels on the mount point's `data-` attributes.
 * They are written by `siteHeader()` in `src/lib/seo/render.ts`.
 */

/** Which of the page's `<picture>` badges to show: the dark ones only in dark mode. */
function syncBadgeArtwork(theme: 'light' | 'dark'): void {
  for (const source of document.querySelectorAll<HTMLSourceElement>('picture source[media]')) {
    // Remember which sources are the dark artwork, because rewriting `media`
    // below removes the words that identified them.
    if (source.getAttribute('media')?.includes('prefers-color-scheme')) source.dataset.darkArtwork = '1';
    if (!source.dataset.darkArtwork) continue;
    // `all` always matches, `not all` never does: the choice follows the
    // visitor's switch rather than their operating system's setting.
    source.setAttribute('media', theme === 'dark' ? 'all' : 'not all');
  }
}

function SiteHeaderIsland(props: Omit<SiteHeaderProps, 'appearance'>) {
  const appearance = useAppearance();
  useEffect(() => syncBadgeArtwork(appearance.theme), [appearance.theme]);
  // A button clicked before this script arrived does its job now.
  useEffect(() => replayEarlyClick(), []);
  return <SiteHeader {...props} appearance={appearance} />;
}

/** Read the mount point's data attributes and draw the header into it. */
export function mountSiteHeader(mount: HTMLElement): void {
  const { base, current, section, sectionPath, pricesChanged, sourcesChecked, degraded, unknown } =
    mount.dataset;
  createRoot(mount).render(
    <StrictMode>
      <SiteHeaderIsland
        base={base ?? '/'}
        current={
          current === 'receipt' || current === 'freeTiers' || current === 'articles' ? current : undefined
        }
        section={section === 'images' || section === 'video' ? section : 'text'}
        sectionPath={sectionPath || undefined}
        freshness={
          unknown === '1'
            ? null
            : {
                pricesChangedOn: pricesChanged || null,
                sourcesCheckedOn: sourcesChecked || null,
                degraded: degraded === '1',
              }
        }
      />
    </StrictMode>,
  );
}

const mount = document.getElementById('site-header');
if (mount) mountSiteHeader(mount);
wireTicker(document.querySelector<HTMLElement>('.ticker'));

// Every generated page loads this script, so it is also where those pages
// start Google Analytics and its notice (promptspend.com only, and nothing while it is paused; src/lib/analytics).
startAnalytics();
// Ahrefs Web Analytics: cookieless, promptspend.com only (src/lib/analytics/ahrefs.ts).
startAhrefsAnalytics();
// Microsoft Clarity recordings and heatmaps: promptspend.com only (src/lib/analytics/clarity.ts).
startClarity();
// Meta Pixel and LinkedIn Insight Tag, page views only: promptspend.com only (src/lib/analytics/ad-pixels.ts).
startAdPixels();
