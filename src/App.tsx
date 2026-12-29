import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Catalog, loadCatalog } from '@/lib/pricing/catalog';
import { FREE_TIERS_URL, HEALTH_URL, PRICING_URL, REPO_URL } from '@/config';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { SiteFooter } from '@/components/SiteFooter';
import { useAppearance, ACCENTS } from '@/state/useAppearance';
import { useEstimator } from '@/state/useEstimator';
import { Header, VIEWS, type ViewId } from '@/components/Header';
import { alertsLinkToken } from '@/lib/alerts/link-token';
import { trackKeyEvent } from '@/lib/analytics/events';
import { markAppReady } from '@/lib/app-ready';
import { replayEarlyClick } from '@/lib/early-clicks';
import { takeEarlyPrices } from '@/lib/early-prices';
import { loadSavedCatalog } from '@/lib/pricing/saved-catalog';
import { removeStaticShell, staticShellPainted } from '@/lib/static-shell';

/** `#compare` -> 'compare'; anything else -> null. */
function viewFromHash(): ViewId | null {
  const id = window.location.hash.replace(/^#/, '');
  return VIEWS.some((v) => v.id === id) ? (id as ViewId) : null;
}
import { Ticker } from '@/components/Ticker';
import { HomeGuides } from '@/components/HomeGuides';
import { EstimateView } from '@/components/EstimateView';
import { jumpTo } from '@/components/jumpTo';
import { LazyView } from '@/components/LazyView';
import type { Command } from '@/components/CommandPalette';

// Fetched when first opened: most visits never leave the estimator.
const CompareView = lazy(async () => ({ default: (await import('@/components/CompareView')).CompareView }));
const LearnView = lazy(async () => ({ default: (await import('@/components/LearnView')).LearnView }));
const DataView = lazy(async () => ({ default: (await import('@/components/DataView')).DataView }));
const GuidedTour = lazy(async () => ({ default: (await import('@/components/GuidedTour')).GuidedTour }));
const CommandPalette = lazy(async () => ({
  default: (await import('@/components/CommandPalette')).CommandPalette,
}));

const WELCOME_KEY = 'ps.welcomeDismissed';

/**
 * `hasStaticShell`: index.html carries the build's pre-drawn tape, header and
 * hero (src/components/HomeShell.tsx), which stay on screen while the catalog
 * loads and are removed in the frame the full page is drawn.
 */
export default function App({ hasStaticShell = false }: { hasStaticShell?: boolean } = {}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** True while the prices on screen are the build's copy, not today's. */
  const [saved, setSaved] = useState(false);
  // Bumped by "Try again". The scenario lives in the address bar, so nothing a
  // visitor typed is lost by loading the catalog a second time.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // With the build's pre-drawn hero on screen, the full page waits until that
    // hero has been painted, so it is never replaced unseen (src/lib/static-shell.ts).
    const shellPainted = hasStaticShell ? staticShellPainted() : Promise.resolve();
    loadCatalog(PRICING_URL, HEALTH_URL, takeEarlyPrices())
      .then((live) => ({ prices: live, isSaved: false }))
      // A dated price is more use than none. If the copy cannot be had either,
      // the first failure is the one worth reporting.
      .catch((cause: unknown) =>
        loadSavedCatalog().then(
          (copy) => ({ prices: copy, isSaved: true }),
          () => Promise.reject(cause),
        ),
      )
      .then(async ({ prices, isSaved }) => {
        await shellPainted;
        if (cancelled) return;
        setCatalog(prices);
        setSaved(isSaved);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Unknown error');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, hasStaticShell]);

  // Tell deferred work (Google Analytics' script) the page has drawn: either the
  // estimator or the error message is now on screen.
  useEffect(() => {
    if (catalog || error) markAppReady();
  }, [catalog, error]);

  // Before the browser paints the first full view (or the error), take the
  // pre-drawn nodes away, so the page never shows both, or neither.
  useLayoutEffect(() => {
    if (catalog || error) removeStaticShell();
  }, [catalog, error]);

  // A button clicked while only the pre-drawn page was there does its job now.
  // After the layout effect above, so the live buttons are the only ones left.
  useEffect(() => {
    if (catalog) replayEarlyClick();
  }, [catalog]);

  if (error) {
    return (
      <main className="state-message">
        <h1>Pricing data could not be loaded</h1>
        <p>
          This is usually a dropped connection or a slow moment, and your inputs are kept. Try again; if it
          keeps failing, please <a href={`${REPO_URL}/issues/new`}>open an issue</a>.
        </p>
        <p>
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </p>
        <p className="state-message__detail">Technical detail: {error}</p>
      </main>
    );
  }

  if (!catalog) {
    // The pre-drawn top of the page is already on screen; leave it untouched
    // and only tell screen readers what is happening.
    if (hasStaticShell) {
      return (
        <p className="visually-hidden" role="status">
          Loading today&apos;s prices…
        </p>
      );
    }
    return (
      <main className="state-message" aria-live="polite">
        Loading today&apos;s prices…
      </main>
    );
  }

  return (
    <ErrorBoundary>
      {saved && <SavedPricesNotice catalog={catalog} onRetry={() => setAttempt((n) => n + 1)} />}
      <Workspace catalog={catalog} />
    </ErrorBoundary>
  );
}

function SavedPricesNotice({ catalog, onRetry }: { catalog: Catalog; onRetry: () => void }) {
  const date = catalog.generatedAt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <p className="saved-prices" role="status">
      Showing prices from {date}. Live prices could not be loaded.{' '}
      <button type="button" className="link-button" onClick={onRetry}>
        Try again
      </button>
    </p>
  );
}

function Workspace({ catalog }: { catalog: Catalog }) {
  const appearance = useAppearance();
  const estimator = useEstimator(catalog);
  // An emailed preferences link lands on `/#alerts=<token>`, and the panel that
  // reads it lives in Data & Alerts. Landing on Estimate meant the link
  // appeared to do nothing at all.
  // Other pages of the site (the Receipt page's header, for one) link to a view
  // as `/#compare`, `/#learn`, `/#data`, so the hash is honored too.
  const [view, setView] = useState<ViewId>(() =>
    alertsLinkToken() !== null ? 'data' : (viewFromHash() ?? 'estimate'),
  );
  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash();
      if (next) setView(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  /**
   * Models the results' "Get price alerts for these models" button hands to the
   * alerts form, which starts on "Just these" with them ticked. Kept only while
   * Data & Alerts is open: reaching the tab any other way later shows the usual
   * "Everything" default, not a selection from some earlier estimate. Cleared
   * during render (React's adjust-state-on-change pattern) because the cards
   * that read it mount only after the alerts service answers, so it cannot be
   * dropped the moment the tab opens.
   */
  const [alertFollow, setAlertFollow] = useState<readonly string[] | null>(null);
  if (view !== 'data' && alertFollow !== null) setAlertFollow(null);

  /**
   * An id to scroll to once the view holding it has rendered.
   *
   * Switching view and scrolling cannot happen in the same statement: the target
   * lives in a component that has not mounted yet, so `getElementById` returns
   * null. The id is parked here and read by the effect below, which runs after
   * React commits the new view — the first moment the element exists.
   *
   * A ref rather than state, and keyed on `view` rather than on itself: clearing
   * state from inside the effect that reads it is an extra render and a
   * `set-state-in-effect` lint error, and the value is never rendered.
   */
  const scrollTarget = useRef<string | null>(null);

  const showTarget = useCallback(() => {
    const id = scrollTarget.current;
    if (id === null) return;
    scrollTarget.current = null;
    // Focus and scroll by the estimator's shared rule (see jumpTo.ts), which
    // also clears the sticky header at its real height. The plain
    // `scrollIntoView` this used before left the target heading underneath a
    // header that wraps to two rows, as it does below about 1000px wide.
    jumpTo(id);
  }, []);
  // The other pages' "Guided tour" button links here as `/#tour`. It is read
  // while the first render is under way, because the estimator rewrites the
  // address as soon as it mounts and that drops the hash.
  const [tourRequested] = useState(() => window.location.hash === '#tour');
  const [tourStep, setTourStep] = useState<number | null>(tourRequested ? 0 : null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(() => {
    try {
      return tourRequested || localStorage.getItem(WELCOME_KEY) === '1';
    } catch {
      return false;
    }
  });

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const dismissWelcome = useCallback(() => {
    setWelcomeDismissed(true);
    try {
      localStorage.setItem(WELCOME_KEY, '1');
    } catch {
      /* ignore */
    }
  }, []);

  const startTour = useCallback(() => {
    dismissWelcome();
    setView('estimate');
    setTourStep(0);
  }, [dismissWelcome]);

  const stopTour = useCallback(() => setTourStep(null), []);

  // A tour asked for by the address counts as seen, as starting it by hand does;
  // and the same link followed on this page is handled the same way.
  useEffect(() => {
    if (tourRequested) {
      try {
        localStorage.setItem(WELCOME_KEY, '1');
      } catch {
        /* ignore */
      }
    }
    const onHash = () => {
      if (window.location.hash !== '#tour') return;
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      startTour();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [tourRequested, startTour]);

  // Ctrl/Cmd-K opens the palette from anywhere.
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

  /** Built when search opens, not on every change to the estimate: it is a row per model. */
  const buildCommands = (): Command[] => {
    const list: Command[] = VIEWS.map((entry) => ({
      id: `view-${entry.id}`,
      label: `Go to ${entry.label}`,
      kind: 'view',
      run: () => setView(entry.id),
    }));

    list.push(
      {
        id: 'tour',
        label: tourStep === null ? 'Start the guided tour' : 'Stop the guided tour',
        kind: 'tour',
        run: () => (tourStep === null ? startTour() : stopTour()),
      },
      {
        id: 'theme',
        label: appearance.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode',
        kind: 'theme',
        run: appearance.toggleTheme,
      },
      {
        id: 'free-tiers',
        label: 'Compare free tiers: which providers let you start free',
        kind: 'page',
        run: () => window.location.assign(FREE_TIERS_URL),
      },
      {
        id: 'reset',
        label: 'Reset the scenario',
        kind: 'scenario',
        run: () => {
          estimator.reset();
          showToast('Scenario reset');
        },
      },
      {
        id: 'canvas-cool',
        label: 'Canvas: cool paper',
        kind: 'color',
        run: () => appearance.setCanvas('cool'),
      },
      {
        id: 'canvas-warm',
        label: 'Canvas: warm cream',
        kind: 'color',
        run: () => appearance.setCanvas('warm'),
      },
    );

    for (const accent of ACCENTS) {
      list.push({
        id: `accent-${accent.id}`,
        label: `Accent: ${accent.label}`,
        kind: 'color',
        run: () => appearance.setAccent(accent.id),
      });
    }

    for (const model of catalog.selectableModels) {
      const selected = estimator.scenario.modelIds.includes(model.id);
      list.push({
        id: `model-${model.id}`,
        label: `${selected ? 'Remove' : 'Add'} ${model.displayName}`,
        kind: catalog.providerName(model),
        run: () => {
          const result = estimator.toggleModel(model.id);
          if (!result.ok && result.reason) showToast(result.reason);
          else setView('estimate');
        },
      });
    }

    return list;
  };

  return (
    <>
      <Ticker catalog={catalog} />
      <Header
        base={import.meta.env.BASE_URL}
        view={view}
        onView={setView}
        pricesChangedOn={catalog.pricesLastChanged()}
        sourcesCheckedOn={catalog.sourcesLastChecked()}
        degraded={catalog.health?.outcome === 'degraded'}
        tourActive={tourStep !== null}
        tourPulse={!welcomeDismissed && tourStep === null}
        onTour={() => (tourStep === null ? startTour() : stopTour())}
        onCommandPalette={() => setPaletteOpen(true)}
        theme={appearance.theme}
        accent={appearance.accent}
        canvas={appearance.canvas}
        onTheme={appearance.toggleTheme}
        onAccent={appearance.setAccent}
        onCanvas={appearance.setCanvas}
      />

      <main className="main">
        {view === 'estimate' && (
          <EstimateView
            catalog={catalog}
            estimator={estimator}
            search={search}
            onSearch={setSearch}
            onToast={showToast}
            showWelcome={!welcomeDismissed}
            onStartTour={startTour}
            onDismissWelcome={dismissWelcome}
            onOpenData={() => {
              scrollTarget.current = 'build-title';
              setView('data');
            }}
            onFollowAlerts={(modelIds) => {
              trackKeyEvent({ name: 'alerts_from_results', models: modelIds.length });
              setAlertFollow(modelIds);
              scrollTarget.current = 'alerts-title';
              setView('data');
            }}
          />
        )}
        {view === 'estimate' && <HomeGuides base={import.meta.env.BASE_URL} newest={__PS_NEWEST_MODELS__} />}
        {view === 'compare' && (
          <LazyView key="compare" onShown={showTarget}>
            <CompareView
              catalog={catalog}
              selectedIds={estimator.scenario.modelIds}
              rows={estimator.rows}
              conversationsPerDay={estimator.scenario.conversationsPerDay}
              costFor={estimator.costFor}
              onOpenEstimate={() => setView('estimate')}
              onToggle={(id) => {
                const result = estimator.toggleModel(id);
                if (!result.ok && result.reason) showToast(result.reason);
              }}
            />
          </LazyView>
        )}
        {view === 'learn' && (
          <LazyView key="learn" onShown={showTarget}>
            <LearnView catalog={catalog} />
          </LazyView>
        )}
        {view === 'data' && (
          <LazyView key="data" onShown={showTarget}>
            <DataView
              catalog={catalog}
              theme={appearance.theme}
              onToast={showToast}
              followModels={alertFollow ?? undefined}
            />
          </LazyView>
        )}
      </main>

      <SiteFooter catalog={catalog} theme={appearance.theme} />

      {tourStep !== null && (
        <Suspense fallback={null}>
          <GuidedTour step={tourStep} onStep={setTourStep} onFinish={stopTour} />
        </Suspense>
      )}
      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette commands={buildCommands()} onClose={() => setPaletteOpen(false)} />
        </Suspense>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
