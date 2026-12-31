import { Fragment, useEffect, useRef, useState } from 'react';
import type { Accent, Canvas, Theme } from '@/state/useAppearance';
import { formatDay } from '@/lib/engine/day';
import { NAV_LABELS } from '@/lib/links';
import { HeaderMenuButton, HeaderMenuSheet, PaletteOptions, useHeaderMenu } from './HeaderMenu';

export type ViewId = 'estimate' | 'compare' | 'learn' | 'data';

/** The priced media the site covers. Each has its own catalog and pages. */
export type SiteSection = 'text' | 'images' | 'video';

/** The image section's menu, which replaces the calculator's views there. */
export const IMAGE_LINKS: { path: string; label: string }[] = [
  { path: 'images/', label: 'Image prices' },
  { path: 'images/#estimate', label: 'Estimate' },
  { path: 'images/compare/', label: 'Compare' },
];

/** The video section's menu, which replaces the calculator's views there. */
export const VIDEO_LINKS: { path: string; label: string }[] = [
  { path: 'video/', label: 'Video prices' },
  { path: 'video/#estimate', label: 'Estimate' },
  { path: 'video/compare/', label: 'Compare' },
];

export const VIEWS: { id: ViewId; label: string }[] = [
  { id: 'estimate', label: NAV_LABELS.estimate },
  { id: 'compare', label: NAV_LABELS.compare },
  { id: 'learn', label: NAV_LABELS.learn },
  { id: 'data', label: NAV_LABELS.data },
];

export interface HeaderProps {
  /**
   * The calculator view in use, or null on a page that is not the calculator
   * (the Receipt page, the generated pages), where no view is highlighted.
   */
  view: ViewId | null;
  /** The page this header sits on, when it is one of the two linked pages. */
  current?: 'receipt' | 'freeTiers' | 'articles';
  /**
   * Which section the page belongs to: text models (the calculator and its
   * pages, the default), image models (everything under /images/) or video
   * models (everything under /video/). It picks the switcher's highlighted
   * pill and the menu: an image or video page shows its own section's links
   * instead of the calculator's views.
   */
  section?: SiteSection;
  /** The image or video page this header sits on, as a site path, to highlight its link. */
  sectionPath?: string;
  /**
   * The site's base path with its trailing slash (`/` on promptspend.com). A
   * prop rather than an import of `@/config`, which reads `import.meta.env` and
   * so cannot be loaded by the build script that draws this header into the
   * generated pages.
   */
  base: string;
  onView: (view: ViewId) => void;
  /** The day a published rate last actually moved. */
  pricesChangedOn: string | null;
  /** The day the sources were last checked without a problem, if known. */
  sourcesCheckedOn: string | null;
  degraded: boolean;
  /**
   * True while the figures above are not known yet (the Receipt page draws its
   * header before its catalog arrives). The line then holds its height with no
   * words in it, rather than saying "no change recorded", which would be false.
   */
  freshnessLoading?: boolean;
  tourActive: boolean;
  tourPulse: boolean;
  onTour: () => void;
  onCommandPalette: () => void;
  theme: Theme;
  accent: Accent;
  canvas: Canvas;
  onTheme: () => void;
  onAccent: (accent: Accent) => void;
  onCanvas: (canvas: Canvas) => void;
}

export function Header(props: HeaderProps) {
  const appHref = `${props.base}app/`;
  const receiptHref = `${props.base}receipt/`;
  const freeTiersHref = `${props.base}free-tiers/`;
  const articlesHref = `${props.base}writing/`;
  const section = props.section ?? 'text';
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteRef = useRef<HTMLDivElement>(null);
  const paletteButtonRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menu = useHeaderMenu(headerRef, menuButtonRef);

  // The header's real height, for whatever has to stay clear of it: it is one,
  // two or three rows tall depending on the window, and a number written into
  // the stylesheet put half of it over the results.
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--header-height', `${header.offsetHeight}px`);
    });
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!paletteOpen) return;
    const onClick = (event: MouseEvent) => {
      if (!paletteRef.current?.contains(event.target as Node)) setPaletteOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPaletteOpen(false);
      // The swatch that had the keyboard is gone with the menu.
      paletteButtonRef.current?.focus();
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [paletteOpen]);

  return (
    <header className={`header${menu.open ? ' header--menu-open' : ''}`} ref={headerRef}>
      <div className="header__inner">
        {/* A link everywhere, as people expect of a logo: it was plain text until
            2026-12-28, and session recordings showed visitors clicking it for
            nothing. Inside the calculator it opens the Estimate view in place,
            because a reload would throw away the numbers already typed in. */}
        <a
          className="logo"
          href={props.base}
          aria-label="PromptSpend home"
          onClick={(event) => {
            const newTab = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
            if (props.view === null || newTab) return;
            event.preventDefault();
            props.onView('estimate');
            window.scrollTo({ top: 0 });
          }}
        >
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
            <rect
              x="1.5"
              y="1.5"
              width="23"
              height="23"
              rx="6"
              stroke="currentColor"
              strokeWidth="2"
              className="logo__mark"
            />
            <path
              d="M7 9.5h12M7 13.5h8M7 17.5h10"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="logo__mark"
            />
          </svg>
          <span>
            Prompt<span className="logo__mark">Spend</span>
          </span>
        </a>

        <nav className={`nav${section === 'text' ? '' : ' nav--section'}`} aria-label="Main">
          {section !== 'text' ? (
            (section === 'images' ? IMAGE_LINKS : VIDEO_LINKS).map((link) => (
              <a
                key={link.path}
                href={`${props.base}${link.path}`}
                aria-current={props.sectionPath === `/${link.path}` ? 'page' : undefined}
              >
                {link.label}
              </a>
            ))
          ) : (
            <>
              {VIEWS.map((view) => (
                <Fragment key={view.id}>
                  <button
                    type="button"
                    onClick={() => props.onView(view.id)}
                    aria-current={props.view === view.id ? 'page' : undefined}
                  >
                    {view.label}
                  </button>
                  {/* The articles index sits next to Learn: before 2026-12-21 its only
                      link was "Writing" in the footer, so a reader who left an article
                      had no way back to the list. */}
                  {view.id === 'learn' && (
                    <a href={articlesHref} aria-current={props.current === 'articles' ? 'page' : undefined}>
                      {NAV_LABELS.articles}
                    </a>
                  )}
                </Fragment>
              ))}
              <a href={receiptHref} aria-current={props.current === 'receipt' ? 'page' : undefined}>
                {NAV_LABELS.receipt}
              </a>
              <a href={freeTiersHref} aria-current={props.current === 'freeTiers' ? 'page' : undefined}>
                {NAV_LABELS.freeTiers}
              </a>
            </>
          )}
        </nav>

        <div className="header__spacer" />

        <button type="button" className="kbd-button" onClick={props.onCommandPalette}>
          {/* Phones only, where the shortcut beside it means nothing. */}
          <svg
            className="kbd-button__icon"
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20.5 20.5L16 16" />
          </svg>
          <span>
            Search <span className="visually-hidden">&amp; commands</span>
          </span>
          <kbd>Ctrl K</kbd>
        </button>

        {/* The permanent way back to the apps once the launch banner has been
            dismissed. Styled as the tour pill and hidden with it on phones,
            where the header is already full and the footer carries the link. */}
        <a className="tour-toggle get-app" href={appHref} title="Get the iPhone and Android apps">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
            <path d="M10.5 18h3" />
          </svg>
          <span>
            <span className="visually-hidden">Get the</span> Apps
          </span>
        </a>

        <button
          type="button"
          className={`tour-toggle${props.tourActive ? ' tour-toggle--on' : ''}${
            props.tourPulse ? ' tour-toggle--pulse' : ''
          }`}
          aria-pressed={props.tourActive}
          onClick={props.onTour}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 11l18-8-8 18-2.5-7.5L3 11z" />
          </svg>
          Guided tour
        </button>

        {/* Two different facts, deliberately shown as two.
            "Prices last changed" is a property of the market; "sources checked"
            is a property of our pipeline. A single "synced" date conflated them,
            so a week of stable prices looked identical to a broken cron job. */}
        <div
          className={`freshness${props.degraded ? ' freshness--degraded' : ''}`}
          aria-hidden={props.freshnessLoading ? true : undefined}
        >
          <span className="freshness__dot" />
          <span className="freshness__text">
            {props.freshnessLoading ? (
              <>&nbsp;</>
            ) : (
              <>
                <b>prices last changed</b>{' '}
                {props.pricesChangedOn
                  ? formatDay(props.pricesChangedOn)
                  : 'no change recorded since tracking began'}
                {props.sourcesCheckedOn && (
                  <>
                    {' · '}
                    <span className="freshness__checked">
                      {props.degraded ? 'last clean check' : 'sources checked'}{' '}
                      {formatDay(props.sourcesCheckedOn)}
                    </span>
                  </>
                )}
              </>
            )}
          </span>
        </div>

        <div className="palette" ref={paletteRef}>
          <button
            type="button"
            className="icon-button"
            aria-label="Appearance options"
            ref={paletteButtonRef}
            aria-expanded={paletteOpen}
            onClick={() => setPaletteOpen((open) => !open)}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 2.7s6.5 7.1 6.5 11.3a6.5 6.5 0 0 1-13 0C5.5 9.8 12 2.7 12 2.7z" />
            </svg>
          </button>
          {paletteOpen && (
            <div className="palette__pop" role="group" aria-label="Appearance">
              <PaletteOptions header={props} />
            </div>
          )}
        </div>

        <button
          type="button"
          className="icon-button"
          aria-label={props.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          onClick={props.onTheme}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
          </svg>
        </button>

        {/* Phones only (header.css). Last, so the buttons before it keep their
            places between the pre-drawn header and the live one (`early-clicks.ts`). */}
        <HeaderMenuButton menu={menu} buttonRef={menuButtonRef} />
      </div>
      {/* The section switcher: which kind of AI pricing the page is about. A
          row of its own under the header on every page, short enough to fit a
          375px phone screen without scrolling sideways. Real links, and on
          the home page the only ones beside the menu that lead to these
          sections: three cards under it said the same until 2026-12-30. */}
      <nav className="sections" aria-label="Pricing sections">
        <a href={props.base} aria-current={section === 'text' ? 'true' : undefined}>
          Text
        </a>
        <a href={`${props.base}images/`} aria-current={section === 'images' ? 'true' : undefined}>
          Images
        </a>
        <a href={`${props.base}video/`} aria-current={section === 'video' ? 'true' : undefined}>
          Video
        </a>
      </nav>
      <HeaderMenuSheet menu={menu} header={props} />
    </header>
  );
}
