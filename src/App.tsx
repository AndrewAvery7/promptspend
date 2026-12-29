import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Catalog, loadCatalog } from '@/lib/pricing/catalog';
import { HEALTH_URL, PRICING_URL, REPO_URL } from '@/config';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { SiteFooter } from '@/components/SiteFooter';
import { useAppearance } from '@/state/useAppearance';
import { useEstimator } from '@/state/useEstimator';
import { Header, VIEWS, type ViewId } from '@/components/Header';
import { announce } from '@/lib/announce';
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
import { LiveStatus } from '@/components/LiveStatus';
import { SkipLink } from '@/components/SkipLink';

// Fetched when first opened: most visits never leave the estimator.
const CompareView = lazy(async () => ({ default: (await import('@/components/CompareView')).CompareView }));
const LearnView = lazy(async () => ({ default: (await import('@/components/LearnView')).LearnView }));
const DataView = lazy(async () => ({ default: (await import('@/components/DataView')).DataView }));
const GuidedTour = lazy(async () => ({ default: (await import('@/components/GuidedTour')).GuidedTour }));
const CommandPalette = lazy(async () => ({
  default: (await import('@/components/CommandPalette')).CommandPalette,
}));

const WELCOME_KEY = 'ps.welcomeDismissed';

/** What the browser tab says in each view; Estimate keeps the page's own title. */
const TITLES: Record<ViewId, string> = {
  estimate: document.title,
  compare: 'Compare LLM prices | PromptSpend',
  learn: 'Learn how AI pricing works | PromptSpend',
  data: 'Price data and alerts | PromptSpend',
};

/** Long enough to read twice, and for a screen magnifier to be moved to it. */
const TOAST_MS = 6000;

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
    if (id !== `${view}-heading`) {
      jumpTo(id);
      return;
    }
    // A new view is a new page: start at its top, with the keyboard on its heading.
    document.getElementById(id)?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [view]);

  /** Shows a view, then moves the keyboard to its heading, or to `target` inside it. */
  const openView = useCallback(
    (next: ViewId, target = `${next}-heading`) => {
      scrollTarget.current = target;
      // After the search or menu that asked has closed and handed the keyboard back.
      if (next === view) window.setTimeout(showTarget);
      else setView(next);
    },
    [view, showTarget],
  );

  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash();
      if (next) openView(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [openView]);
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

  useEffect(() => {
    document.title = TITLES[view];
    // The other views are fetched when first opened, and say so themselves (`LazyView`).
    if (view === 'estimate') showTarget();
  }, [view, showTarget]);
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

  // Drawn for the eye, and read out by the page's permanent status line: a
  // message that arrives with its own live region is often not read at all.
  const showToast = useCallback((message: string) => {
    setToast(message);
    announce(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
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

  return (
    <>
      <SkipLink to="main">Skip to content</SkipLink>
      <LiveStatus rows={estimator.rows} />
      <Ticker catalog={catalog} />
      <Header
        base={import.meta.env.BASE_URL}
        view={view}
        onView={openView}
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

      {tourStep !== null && (
        <Suspense fallback={null}>
          <GuidedTour step={tourStep} onStep={setTourStep} onFinish={stopTour} />
        </Suspense>
      )}

      <main className="main" id="main" tabIndex={-1}>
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
              openView('data', 'build-title');
            }}
            onFollowAlerts={(modelIds) => {
              trackKeyEvent({ name: 'alerts_from_results', models: modelIds.length });
              setAlertFollow(modelIds);
              openView('data', 'alerts-title');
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
              onOpenEstimate={() => openView('estimate', 'workload-title')}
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

      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            base={import.meta.env.BASE_URL}
            catalog={catalog}
            appearance={appearance}
            onView={openView}
            tourActive={tourStep !== null}
            onTour={() => (tourStep === null ? startTour() : stopTour())}
            onReset={() => {
              estimator.reset();
              showToast('Scenario reset');
            }}
            selectedIds={estimator.scenario.modelIds}
            onAdd={(id) => {
              const result = estimator.toggleModel(id);
              if (!result.ok && result.reason) showToast(result.reason);
              else openView('estimate', 'results-title');
            }}
            onClose={() => setPaletteOpen(false)}
          />
        </Suspense>
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
