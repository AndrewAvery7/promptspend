import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Header, type SiteSection, type ViewId } from '@/components/Header';
import type { useAppearance } from '@/state/useAppearance';
import type { Catalog } from '@/lib/pricing/catalog';

// Fetched when search is first opened: these pages are read far more than searched.
const CommandPalette = lazy(async () => ({
  default: (await import('@/components/CommandPalette')).CommandPalette,
}));

/**
 * The calculator's header for every page that is not the calculator: the
 * Receipt page and, through `src/chrome/site-header.tsx`, the generated pages.
 *
 * It is the very same `Header` the calculator draws - logo, six links, search,
 * Apps, Guided tour, accent and canvas picker, dark mode and the freshness line -
 * with the pieces that belong to the calculator's own state replaced by ways
 * into it. A view is a link to `/#compare` and the others; the tour is
 * `/#tour`, which the calculator reads on arrival; the search palette offers
 * those same destinations, the site's pages and every model's page.
 *
 * The appearance comes in as a prop, because the page already owns one
 * `useAppearance` and a second would keep its own idea of the theme.
 */

export interface SiteHeaderProps {
  /** Site base path with its trailing slash. */
  base: string;
  current?: 'receipt' | 'freeTiers' | 'articles';
  /** The image and video sections' pages pass `images` or `video`; everything else is text. */
  section?: SiteSection;
  /** On an image or video page, its own path, to highlight its menu link. */
  sectionPath?: string;
  appearance: ReturnType<typeof useAppearance>;
  /** Null while unknown; the line is then drawn empty rather than wrong. */
  freshness: { pricesChangedOn: string | null; sourcesCheckedOn: string | null; degraded: boolean } | null;
  /** A catalog the page already holds. Without one, the search reads its own when opened. */
  catalog?: Catalog | null;
}

export function SiteHeader({
  base,
  current,
  section,
  sectionPath,
  appearance,
  freshness,
  catalog,
}: SiteHeaderProps) {
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Ctrl/Cmd-K opens the palette from anywhere, as it does in the calculator.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const goTo = useCallback((path: string) => window.location.assign(`${base}${path}`), [base]);
  const goToView = useCallback((view: ViewId) => goTo(view === 'estimate' ? '' : `#${view}`), [goTo]);

  return (
    <>
      <Header
        base={base}
        view={null}
        current={current}
        section={section}
        sectionPath={sectionPath}
        onView={goToView}
        pricesChangedOn={freshness?.pricesChangedOn ?? null}
        sourcesCheckedOn={freshness?.sourcesCheckedOn ?? null}
        degraded={freshness?.degraded ?? false}
        freshnessLoading={freshness === null}
        tourActive={false}
        tourPulse={false}
        onTour={() => goTo('#tour')}
        onCommandPalette={() => setPaletteOpen(true)}
        theme={appearance.theme}
        accent={appearance.accent}
        canvas={appearance.canvas}
        onTheme={appearance.toggleTheme}
        onAccent={appearance.setAccent}
        onCanvas={appearance.setCanvas}
      />
      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            base={base}
            catalog={catalog}
            appearance={appearance}
            onView={goToView}
            onTour={() => goTo('#tour')}
            onClose={() => setPaletteOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
