import { useState } from 'react';
import { NAV_LABELS } from '@/lib/links';
import type { HeaderProps, ViewId } from './Header';
import { PaletteOptions } from './HeaderMenu';

function Chevron() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3l5 5-5 5" />
    </svg>
  );
}

/** Everything the header leaves out on a phone, on one sheet. */
export function HeaderMenuSheet({
  top,
  close,
  header,
}: {
  top: number;
  close: () => void;
  header: HeaderProps;
}) {
  const [colorsOpen, setColorsOpen] = useState(false);

  const view = (id: ViewId) => (
    <button
      type="button"
      aria-current={header.view === id ? 'page' : undefined}
      onClick={() => {
        close();
        header.onView(id);
      }}
    >
      {NAV_LABELS[id]}
      <Chevron />
    </button>
  );
  const page = (path: string, label: string, current?: HeaderProps['current']) => (
    <a
      href={`${header.base}${path}`}
      aria-current={current && header.current === current ? 'page' : undefined}
    >
      {label}
      <Chevron />
    </a>
  );

  return (
    <div className="menu-sheet" id="header-menu" style={{ top }}>
      <nav aria-label="Menu">
        {view('estimate')}
        {view('compare')}
        {page('free-tiers/', NAV_LABELS.freeTiers, 'freeTiers')}
        {page('receipt/', NAV_LABELS.receipt, 'receipt')}
        {page('writing/', NAV_LABELS.articles, 'articles')}
        {view('learn')}
        {view('data')}
        {page('app/', 'Get the app')}
      </nav>
      <div className="menu-sheet__more">
        <button
          type="button"
          onClick={() => {
            close();
            header.onTour();
          }}
        >
          Take the guided tour
          <Chevron />
        </button>
        <button type="button" role="switch" aria-checked={header.theme === 'dark'} onClick={header.onTheme}>
          Dark mode
          <span className="menu-switch" aria-hidden="true" />
        </button>
        <button type="button" aria-expanded={colorsOpen} onClick={() => setColorsOpen((now) => !now)}>
          Colors
          <span className="menu-swatch" aria-hidden="true" />
        </button>
        {colorsOpen && (
          <div className="menu-sheet__colors" role="group" aria-label="Colors">
            <PaletteOptions header={header} />
          </div>
        )}
      </div>
      {header.sourcesCheckedOn && (
        <p className={`menu-sheet__foot${header.degraded ? ' menu-sheet__foot--degraded' : ''}`}>
          {header.degraded ? 'Last clean price check' : 'Prices checked'} {longDate(header.sourcesCheckedOn)}
        </p>
      )}
    </div>
  );
}

function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
