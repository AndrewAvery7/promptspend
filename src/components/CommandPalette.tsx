import { PRIVATE_BOX } from '@/lib/analytics/private-box';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadCatalog, type Catalog } from '@/lib/pricing/catalog';
import { encodeScenario, DEFAULT_SCENARIO } from '@/lib/url/scenario';
import { matches, modelResults, siteActions, type Action, type ModelResult } from './search-commands';
import type { SearchContext } from './search-commands';

interface CommandPaletteProps extends Omit<SearchContext, 'open'> {
  /** The site's base path with its trailing slash. */
  base: string;
  /** The price list, when the page already holds one. Otherwise it is fetched here. */
  catalog?: Catalog | null;
  /** On the calculator, adds the model in place. Elsewhere, Add opens the calculator with it. */
  onAdd?: (id: string) => void;
  selectedIds?: readonly string[];
  onClose: () => void;
}

const MAX_RESULTS = 9;
const NONE: readonly string[] = [];

type Row = Action | ModelResult;

/**
 * Search and commands, the same on every page: each model with its price, the
 * site's pages, and the appearance settings.
 *
 * The keyboard never leaves the text box. The highlighted row is named to a
 * screen reader through `aria-activedescendant` (the combobox pattern), so what
 * is highlighted and what Enter opens can no longer be two different rows.
 */
export function CommandPalette({
  base,
  catalog,
  onAdd,
  selectedIds = NONE,
  onClose,
  appearance,
  onView,
  onTour,
  tourActive,
  onReset,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [fetched, setFetched] = useState<Catalog | null>(null);
  const [status, setStatus] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const prices = catalog ?? fetched;

  useEffect(() => {
    if (catalog) return;
    let cancelled = false;
    loadCatalog(`${base}data/pricing.json`)
      .then((loaded) => {
        if (!cancelled) setFetched(loaded);
      })
      .catch(() => {
        /* the search still offers everything but the models */
      });
    return () => {
      cancelled = true;
    };
  }, [catalog, base]);

  const open = (path: string) => window.location.assign(`${base}${path}`);
  const actions = siteActions({ appearance, onView, onTour, tourActive, onReset, open });
  const models = useMemo(() => (prices ? modelResults(prices, new Date()) : []), [prices]);

  // Nothing typed yet: the places to go. Once something is, models come first.
  const needle = query.trim().toLowerCase();
  const found: Row[] = needle
    ? [
        ...models.filter(({ model, provider }) => matches(needle, model.displayName, provider)),
        ...actions.filter((action) => matches(needle, action.label, action.kind)),
      ]
    : actions;
  const results = found.slice(0, MAX_RESULTS);
  const current = results[Math.min(selected, results.length - 1)];

  /**
   * Focus goes into the search on open and back where it came from on close.
   * Dropping it on `<body>` instead means a keyboard user who presses Escape
   * has to tab from the top of the document to get back to what they were
   * doing: the dialog is only usable if it hands focus back.
   */
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => opener?.focus?.();
  }, []);

  // Said once typing pauses. A line of its own: the dialog hides the page's.
  const count =
    results.length === 0
      ? 'No matches'
      : results.length < found.length
        ? `Showing ${results.length} of ${found.length}. Keep typing to narrow.`
        : `${results.length} ${results.length === 1 ? 'result' : 'results'}`;
  useEffect(() => {
    if (!needle) return;
    const timer = window.setTimeout(() => setStatus(count), 500);
    return () => window.clearTimeout(timer);
  }, [needle, count]);

  const add = (row: ModelResult) => {
    if (onAdd) onAdd(row.model.id);
    else open(`?${encodeScenario({ ...DEFAULT_SCENARIO, modelIds: [row.model.id] })}`);
    onClose();
  };
  const run = (row: Row) => {
    if (!('model' in row)) row.run();
    else if (row.path) open(row.path);
    else return add(row);
    onClose();
  };
  const move = (to: number) => {
    setSelected(to);
    listRef.current?.children[to]?.scrollIntoView?.({ block: 'nearest' });
  };

  return (
    <div
      className="cmdk"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
        // Anywhere else in the window, the text box keeps the keyboard.
        else if (event.target !== inputRef.current) event.preventDefault();
      }}
    >
      <div className="cmdk__box">
        <input
          {...PRIVATE_BOX}
          ref={inputRef}
          type="text"
          role="combobox"
          value={query}
          placeholder="Search models, pages and settings…"
          aria-label="Search models and commands"
          aria-expanded={results.length > 0}
          aria-controls="cmdk-list"
          aria-autocomplete="list"
          aria-activedescendant={current ? `cmdk-${current.id}` : undefined}
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
            // A new query means a new result list; keeping the old index would
            // leave the highlight on whatever happens to be in that position.
            setSelected(0);
          }}
          onKeyDown={(event) => {
            const at = Math.min(selected, results.length - 1);
            if (event.key === 'Escape') {
              // Not also the tour's Escape, or the menu's, behind this window.
              event.stopPropagation();
              onClose();
            } else if (event.key === 'Tab') event.preventDefault();
            else if (event.key === 'ArrowDown') {
              event.preventDefault();
              move(Math.min(at + 1, results.length - 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              move(Math.max(at - 1, 0));
            } else if (event.key === 'Enter' && current) {
              event.preventDefault();
              if ((event.ctrlKey || event.metaKey) && 'model' in current) add(current);
              else run(current);
            }
          }}
        />
        <div className="cmdk__list" id="cmdk-list" role="listbox" aria-label="Results" ref={listRef}>
          {results.map((row, index) => (
            <div
              key={row.id}
              id={`cmdk-${row.id}`}
              className="cmdk__item"
              role="option"
              aria-selected={row === current}
              onMouseMove={() => setSelected(index)}
              onClick={() => run(row)}
            >
              {'model' in row ? (
                <>
                  <span className="cmdk__model">
                    <b>{row.model.displayName}</b> <span>{row.provider}</span>
                  </span>{' '}
                  <span className="cmdk__price">{row.price}</span>
                  {/* For a mouse or a thumb; the keyboard's way is Ctrl Enter. A
                      real button inside an option is one no screen reader can reach. */}
                  <span
                    className="cmdk__add"
                    aria-hidden="true"
                    onClick={(event) => {
                      event.stopPropagation();
                      add(row);
                    }}
                  >
                    {selectedIds.includes(row.model.id) ? 'Remove' : '+ Add'}
                  </span>
                </>
              ) : (
                <>
                  {row.label} <span className="kind">{row.kind}</span>
                </>
              )}
            </div>
          ))}
        </div>
        {results.length === 0 && <p className="cmdk__empty">No matches</p>}
        <p className="cmdk__foot">
          {results.length < found.length && <span>{count}</span>}
          <span className="cmdk__keys">
            {current && 'model' in current
              ? 'Enter opens the price page · Ctrl Enter adds it to your estimate · Esc closes'
              : 'Enter opens it · Esc closes'}
          </span>
        </p>
        <p className="visually-hidden" role="status">
          {needle ? status : ''}
        </p>
      </div>
    </div>
  );
}
