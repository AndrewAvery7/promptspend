import { lazy, Suspense, useCallback, useEffect, useState, type RefObject } from 'react';
import { ACCENTS } from '@/state/useAppearance';
import type { HeaderProps } from './Header';

const loadSheet = () => import('./HeaderMenuSheet');
const Sheet = lazy(async () => ({ default: (await loadSheet()).HeaderMenuSheet }));

/** Added to <html> while the menu is open, to stop the page scrolling behind it. */
const OPEN_CLASS = 'menu-open';
/** The width from which the header shows its own links (header.css). */
const WIDE = '(min-width: 761px)';

/** Makes everything but `header` and its ancestors inert; returns the undo. */
function coverPage(header: HTMLElement | null): () => void {
  const covered: HTMLElement[] = [];
  let node = header;
  while (node?.parentElement && node !== document.body) {
    for (const sibling of node.parentElement.children) {
      if (sibling === node || !(sibling instanceof HTMLElement) || sibling.inert) continue;
      sibling.inert = true;
      covered.push(sibling);
    }
    node = node.parentElement;
  }
  return () => covered.forEach((element) => (element.inert = false));
}

/**
 * Keeps Tab going round the header while the menu covers the rest of the page.
 * With everything else inert, the stop after the last item would be the
 * browser's own controls, which reads as the menu having lost the focus.
 */
function wrapTab(event: KeyboardEvent, header: HTMLElement | null) {
  const stops = [...(header?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [])].filter(
    (element) => element.getClientRects().length > 0,
  );
  const leaving = event.shiftKey ? stops[0] : stops[stops.length - 1];
  if (!leaving || document.activeElement !== leaving) return;
  event.preventDefault();
  (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
}

/**
 * Whether the phone menu is open, and what has to happen around it.
 *
 * It is a disclosure rather than a dialog: focus stays on the button that opened
 * it, whose next Tab stop is the first item. Everything outside the header is
 * made inert meanwhile, so neither Tab nor a screen reader can wander into the
 * page the menu covers.
 */
export function useHeaderMenu(headerRef: RefObject<HTMLElement>, toggleRef: RefObject<HTMLButtonElement>) {
  /** Where the sheet starts, in viewport pixels: the foot of the header's row. Null while closed. */
  const [top, setTop] = useState<number | null>(null);
  const open = top !== null;

  const close = useCallback(() => {
    setTop(null);
    toggleRef.current?.focus();
  }, [toggleRef]);

  const toggle = useCallback(() => {
    if (open) return close();
    const row = toggleRef.current?.parentElement;
    setTop(Math.max(0, Math.round(row?.getBoundingClientRect().bottom ?? 0)));
  }, [open, close, toggleRef]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.classList.add(OPEN_CLASS);

    const uncover = coverPage(headerRef.current);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') wrapTab(event, headerRef.current);
    };
    document.addEventListener('keydown', onKey);
    // Turned sideways or widened past the breakpoint, the header shows its own links again.
    const wide = window.matchMedia?.(WIDE);
    const onWide = () => wide?.matches && setTop(null);
    wide?.addEventListener?.('change', onWide);
    return () => {
      root.classList.remove(OPEN_CLASS);
      uncover();
      document.removeEventListener('keydown', onKey);
      wide?.removeEventListener?.('change', onWide);
    };
  }, [open, close, headerRef]);

  return { open, top, toggle, close };
}

export type HeaderMenuState = ReturnType<typeof useHeaderMenu>;

/**
 * The sheet itself, in a file of its own: every page of the site carries this
 * header and only a phone ever opens the menu, so only a phone fetches it, once
 * the page has drawn and before anybody can reach for the button.
 */
export function HeaderMenuSheet({ menu, header }: { menu: HeaderMenuState; header: HeaderProps }) {
  useEffect(() => {
    if (window.matchMedia?.(WIDE).matches === false) loadSheet().catch(() => undefined);
  }, []);
  if (menu.top === null) return null;
  return (
    <Suspense fallback={<div className="menu-sheet" id="header-menu" style={{ top: menu.top }} />}>
      <Sheet top={menu.top} close={menu.close} header={header} />
    </Suspense>
  );
}

export function HeaderMenuButton({
  menu,
  buttonRef,
}: {
  menu: HeaderMenuState;
  buttonRef: RefObject<HTMLButtonElement>;
}) {
  return (
    <button
      type="button"
      className="menu-button"
      ref={buttonRef}
      aria-expanded={menu.open}
      aria-controls="header-menu"
      onClick={menu.toggle}
    >
      <svg viewBox="0 0 18 18" aria-hidden="true">
        <path d={menu.open ? 'M4 4l10 10M14 4L4 14' : 'M2.5 4.5h13M2.5 9h13M2.5 13.5h13'} />
      </svg>
      {menu.open ? 'Close' : 'Menu'}
    </button>
  );
}

/** The accent and canvas choices: in the header's popover on a wide screen, in the menu on a phone. */
export function PaletteOptions({ header }: { header: HeaderProps }) {
  return (
    <>
      <div className="palette__row">
        <span className="palette__label">Accent</span>
        {ACCENTS.map((option) => (
          <button
            key={option.id}
            type="button"
            className="swatch"
            style={{ background: option.swatch }}
            title={option.label}
            aria-label={`${option.label} accent`}
            aria-pressed={header.accent === option.id}
            onClick={() => header.onAccent(option.id)}
          />
        ))}
      </div>
      <div className="palette__row">
        <span className="palette__label">Canvas</span>
        <button
          type="button"
          className="canvas-chip"
          aria-pressed={header.canvas === 'cool'}
          onClick={() => header.onCanvas('cool')}
        >
          <i style={{ background: '#EBEFF5' }} />
          Cool
        </button>
        <button
          type="button"
          className="canvas-chip"
          aria-pressed={header.canvas === 'warm'}
          onClick={() => header.onCanvas('warm')}
        >
          <i style={{ background: '#F5F1E8' }} />
          Warm
        </button>
      </div>
    </>
  );
}
