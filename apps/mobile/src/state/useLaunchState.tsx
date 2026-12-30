import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  type Dispatch,
  type PropsWithChildren,
  type SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import {
  Catalog,
  DEFAULT_SCENARIO,
  SUGGESTED_CACHE_SHARE,
  cacheReuse,
  reusesHistory,
  reusesPrompt,
  type Scenario as SharedScenario,
} from '@promptspend/core';
import { hasExactTokenizer } from '@promptspend/core/tokenize/exact';

import {
  loadMobileCatalog,
  readSavedCatalog,
  isMobileCatalogFresh,
  MOBILE_CATALOG_MAX_AGE_MS,
  type MobileCatalogResult,
} from '@/data/catalog';
import { PLAIN_ASSUMPTIONS, readAssumptions, type CostAssumptions } from '@/lib/costAssumptions';
import { defaultComparisonSelection } from '@/lib/comparison';
import { priceCheckLine } from '@/lib/priceCheck';
import { addScenario, mergeSavedData, type SavedData, type SavedDataMerge } from '@/lib/savedData';
import { PRICE_RECHECK_MS } from '@/lib/useOnReturn';
import { trackEvent, trackOnce } from '@/lib/usageStats';
import { useExactTokens } from '@/lib/exactTokens';
import {
  createDefaultPromptInputs,
  withExactTokens,
  workloadForModel,
  type PromptFieldKey,
  type PromptInputState,
} from '@/lib/promptInput';
import { type PersistedLaunchState } from '@/state/launchPersistence';
import { DurableLaunchStore } from '@/state/durableLaunchStore';
import { assertNumericDraftsValid, discardNumericDrafts } from '@/lib/numericDrafts';
import {
  duplicateSavedScenario,
  normalizeScenarioName,
  renameSavedScenarios,
} from '@/state/scenarioLifecycle';

export { STORAGE_KEY, QUARANTINE_STORAGE_KEY } from '@/state/durableLaunchStore';
export const DEFAULT_MODEL_ID = 'claude-sonnet-5';

export interface WorkloadState {
  conversationsPerDay: number;
  monthlyActiveUsers: number;
  outputTokens: number;
  revenuePerUserPerMonth: number;
  systemTokens: number;
  turns: number;
  userTokens: number;
}

/** The website's starting values, so both open on the same estimate. */
export const DEFAULT_WORKLOAD: WorkloadState = {
  conversationsPerDay: DEFAULT_SCENARIO.conversationsPerDay,
  monthlyActiveUsers: DEFAULT_SCENARIO.monthlyActiveUsers,
  outputTokens: DEFAULT_SCENARIO.outputTokens,
  revenuePerUserPerMonth: DEFAULT_SCENARIO.revenuePerUserPerMonth,
  systemTokens: DEFAULT_SCENARIO.systemTokens,
  turns: DEFAULT_SCENARIO.turns,
  userTokens: DEFAULT_SCENARIO.userTokens,
};

export interface ScenarioPreset {
  description: string;
  id: string;
  label: string;
  workload: WorkloadState;
}

export const SCENARIO_PRESETS: readonly ScenarioPreset[] = [
  {
    id: 'support',
    label: 'Customer support',
    description: 'A multi-turn assistant handling product and account questions.',
    workload: {
      conversationsPerDay: 2500,
      monthlyActiveUsers: 1000,
      outputTokens: 700,
      revenuePerUserPerMonth: 0,
      systemTokens: 1200,
      turns: 6,
      userTokens: 280,
    },
  },
  {
    id: 'documents',
    label: 'Document analysis',
    description: 'Long source material with a focused structured response.',
    workload: {
      conversationsPerDay: 350,
      monthlyActiveUsers: 200,
      outputTokens: 1200,
      revenuePerUserPerMonth: 0,
      systemTokens: 900,
      turns: 1,
      userTokens: 18000,
    },
  },
  {
    id: 'coding',
    label: 'Coding assistant',
    description: 'Repository context, iterative questions, and detailed code output.',
    workload: {
      conversationsPerDay: 900,
      monthlyActiveUsers: 300,
      outputTokens: 1800,
      revenuePerUserPerMonth: 20,
      systemTokens: 1600,
      turns: 5,
      userTokens: 1400,
    },
  },
  {
    id: 'content',
    label: 'Content generation',
    description: 'A concise brief that produces a longer drafted response.',
    workload: {
      conversationsPerDay: 500,
      monthlyActiveUsers: 250,
      outputTokens: 2200,
      revenuePerUserPerMonth: 15,
      systemTokens: 700,
      turns: 1,
      userTokens: 600,
    },
  },
  {
    id: 'classification',
    label: 'High-volume classification',
    description: 'Small inputs and outputs repeated at operational scale.',
    workload: {
      conversationsPerDay: 100000,
      monthlyActiveUsers: 10000,
      outputTokens: 16,
      revenuePerUserPerMonth: 0,
      systemTokens: 220,
      turns: 1,
      userTokens: 180,
    },
  },
] as const;

export interface ActiveDraft {
  /** Absent in anything saved before the two caching questions. */
  assumptions?: CostAssumptions;
  batchEnabled: boolean;
  cacheEnabled: boolean;
  cacheSharePercent: number;
  comparisonIds: string[];
  pastedFields: PromptFieldKey[];
  reasoningMultiplier: number;
  selectedId: string;
  workload: WorkloadState;
}

export interface SavedScenario extends ActiveDraft {
  id: string;
  name: string;
  savedAt: string;
  /** What it came to a month when it was saved. Older saves do not have it. */
  savedMonthly?: number;
}

interface LaunchStateValue {
  /** The models a "Get price alerts" button asked for; a new object each time. */
  alertRequest: { modelIds: string[] } | null;
  requestAlertsFor: (modelIds: string[]) => void;
  applySharedScenario: (scenario: SharedScenario) => void;
  applyPreset: (preset: ScenarioPreset) => void;
  assumptions: CostAssumptions;
  batchEnabled: boolean;
  /** A hit rate typed in as a number, from an older save or link. The two caching questions replace it. */
  cacheEnabled: boolean;
  cacheSharePercent: number;
  catalogError: string | null;
  catalogResult: MobileCatalogResult | null;
  comparisonIds: string[];
  /** Says so when a chosen model is no longer sold and another stands in for it. */
  modelNotice: ModelNotice | null;
  /** Keeps the stand-in and stops the notice. */
  dismissModelNotice: () => void;
  /** When the prices on screen were downloaded, and whether newer ones are coming. */
  priceCheck: string | null;
  completeOnboarding: () => Promise<boolean>;
  clearRestoredPasteNotice: () => void;
  deleteScenario: (id: string) => Promise<boolean>;
  /** Both refuse when 50 are saved, unless told to replace the oldest. */
  duplicateScenario: (scenario: SavedScenario, options?: SaveOptions) => Promise<SavedScenario | null>;
  /** Adds what a saved-data file holds; `null` when this device could not store it. */
  importSavedData: (incoming: SavedData) => Promise<SavedDataMerge | null>;
  favorites: string[];
  hydrated: boolean;
  onboardingComplete: boolean;
  persistenceNotice: string | null;
  persistenceBlocked: boolean;
  persistenceBusy: boolean;
  retryPersistence: () => Promise<void>;
  recoverPersistence: () => Promise<void>;
  assertCurrentPricing: () => void;
  pricingDay: string;
  promptInputs: PromptInputState;
  reasoningMultiplier: number;
  restoredPasteFields: PromptFieldKey[];
  refreshing: boolean;
  refreshCatalog: () => Promise<void>;
  recoverScenario: (scenario: SavedScenario) => Promise<boolean>;
  renameScenario: (id: string, name: string) => Promise<boolean>;
  resetOnboarding: () => Promise<boolean>;
  resetScenario: () => void;
  restoreScenario: (scenario: SavedScenario) => void;
  savedScenarios: SavedScenario[];
  saveScenario: (
    name: string,
    workloadOverride?: WorkloadState,
    options?: SaveOptions,
  ) => Promise<SavedScenario | null>;
  selectedId: string;
  /** Answers one of the two caching questions, or both. */
  answerCaching: (answers: { history?: boolean; prompt?: boolean }) => void;
  setAssumptions: Dispatch<SetStateAction<CostAssumptions>>;
  setBatchEnabled: Dispatch<SetStateAction<boolean>>;
  setComparisonIds: Dispatch<SetStateAction<string[]>>;
  setPromptInputs: Dispatch<SetStateAction<PromptInputState>>;
  setReasoningMultiplier: Dispatch<SetStateAction<number>>;
  setSelectedId: Dispatch<SetStateAction<string>>;
  setWorkload: Dispatch<SetStateAction<WorkloadState>>;
  toggleFavorite: (id: string) => Promise<boolean>;
  setModelsWatched: (ids: readonly string[], watched: boolean) => Promise<boolean>;
  workload: WorkloadState;
}

interface SaveOptions {
  replaceOldest?: boolean;
  savedMonthly?: number;
}

/** Where the current model choice came from, when nobody picked it on screen just now. */
type SelectionOrigin = 'draft' | 'saved' | 'link';

export interface ModelNotice {
  /** The model that was chosen, by name where the catalog still has it. */
  from: string | null;
  /** The model the estimate uses instead. */
  to: string;
  origin: SelectionOrigin;
  /** Models dropped from the comparison for the same reason. */
  dropped: string[];
}

const LaunchStateContext = createContext<LaunchStateValue | null>(null);

export function LaunchStateProvider({ children }: PropsWithChildren) {
  const [catalogResult, setCatalogResult] = useState<MobileCatalogResult | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  // What was asked for, kept even when the catalog no longer sells it. The
  // screens get `selectedId` and `comparisonIds` below, which are always real.
  const [requestedId, setRequestedId] = useState(DEFAULT_MODEL_ID);
  const [requestedComparison, setRequestedComparison] = useState<string[] | null>(null);
  const [selectionOrigin, setSelectionOrigin] = useState<SelectionOrigin | null>(null);
  const catalog = catalogResult?.catalog ?? null;
  const selectedId = useMemo(
    () => (catalog ? resolveSelectedModelId(catalog, requestedId) : requestedId),
    [catalog, requestedId],
  );
  const comparisonIds = useMemo(
    () => effectiveComparison(catalog, requestedComparison),
    [catalog, requestedComparison],
  );
  const modelNotice = useMemo(
    () => describeModelChange(catalog, requestedId, requestedComparison, selectionOrigin),
    [catalog, requestedComparison, requestedId, selectionOrigin],
  );
  const [workload, setWorkload] = useState(DEFAULT_WORKLOAD);
  const [typedInputs, setPromptInputs] = useState(createDefaultPromptInputs);
  const pastedTexts = useMemo(
    () => Object.values(typedInputs).map((field) => (field.mode === 'text' ? field.text : '')),
    [typedInputs],
  );
  const openAiCounts = useExactTokens(
    pastedTexts,
    [selectedId, ...comparisonIds].some((id) => {
      const model = catalog?.get(id);
      return model !== undefined && hasExactTokenizer(model.tokenizer);
    }),
  );
  const promptInputs = useMemo(() => withExactTokens(typedInputs, openAiCounts), [openAiCounts, typedInputs]);
  const [cacheEnabled, setCacheEnabled] = useState(false);
  const [cacheSharePercent, setCacheSharePercent] = useState(SUGGESTED_CACHE_SHARE * 100);
  const [assumptions, setAssumptions] = useState(PLAIN_ASSUMPTIONS);
  const [reasoningMultiplier, setReasoningMultiplier] = useState(1);
  const [batchEnabled, setBatchEnabled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** A quiet check: no spinner, because the prices on screen are still good. */
  const [checking, setChecking] = useState(true);
  const [checkFailed, setCheckFailed] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [alertRequest, setAlertRequest] = useState<{ modelIds: string[] } | null>(null);
  const requestAlertsFor = useCallback((modelIds: string[]) => setAlertRequest({ modelIds }), []);
  const [savedScenarios, setSavedScenarios] = useState<SavedScenario[]>([]);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [restoredPasteFields, setRestoredPasteFields] = useState<PromptFieldKey[]>([]);
  const appState = useRef(AppState.currentState);
  const [store] = useState(() => new DurableLaunchStore(AsyncStorage));
  const [persistenceBlocked, setPersistenceBlocked] = useState(false);
  const [persistenceBusy, setPersistenceBusy] = useState(false);
  const pendingWrites = useRef(0);
  const savingScenario = useRef(false);
  const refreshSequence = useRef(0);
  const [clock, setClock] = useState(() => Date.now());
  const pricingDay = new Date(clock).toISOString().slice(0, 10);

  const restoreActiveDraft = useCallback((draft: ActiveDraft | null) => {
    if (!draft) return;
    discardNumericDrafts();
    setRequestedId(draft.selectedId);
    setRequestedComparison(draft.comparisonIds.length > 0 ? [...draft.comparisonIds] : null);
    setSelectionOrigin('draft');
    setWorkload({ ...draft.workload });
    setPromptInputs(createDefaultPromptInputs());
    setCacheEnabled(draft.cacheEnabled);
    setCacheSharePercent(draft.cacheSharePercent);
    setAssumptions(readAssumptions(draft.assumptions));
    setReasoningMultiplier(draft.reasoningMultiplier);
    setBatchEnabled(draft.batchEnabled);
    setRestoredPasteFields([...draft.pastedFields]);
  }, []);

  const publishPersistedState = useCallback((state: PersistedLaunchState) => {
    setFavorites(state.favorites);
    setSavedScenarios(state.savedScenarios);
    setOnboardingComplete(state.onboardingComplete);
  }, []);

  const retryPersistence = useCallback(async () => {
    if (pendingWrites.current > 0) return;
    pendingWrites.current += 1;
    setHydrated(false);
    try {
      const result = await store.load();
      publishPersistedState(result.state);
      restoreActiveDraft(result.state.activeDraft);
      setPersistenceNotice(result.notice);
      setPersistenceBlocked(result.blocked);
    } catch (error) {
      setPersistenceNotice(
        error instanceof Error ? error.message : 'Reading saved data failed. Please retry.',
      );
    } finally {
      pendingWrites.current -= 1;
      setHydrated(true);
    }
  }, [publishPersistedState, restoreActiveDraft, store]);

  const persist = useCallback(
    async (change: (state: PersistedLaunchState) => PersistedLaunchState) => {
      pendingWrites.current += 1;
      setPersistenceBusy(true);
      try {
        publishPersistedState(await store.mutate(change));
        setPersistenceNotice(null);
        return true;
      } catch (error) {
        setPersistenceNotice(
          error instanceof Error
            ? `Not saved: ${error.message}`
            : 'Not saved. Device storage is unavailable; please retry.',
        );
        return false;
      } finally {
        pendingWrites.current -= 1;
        setPersistenceBusy(pendingWrites.current > 0);
      }
    },
    [publishPersistedState, store],
  );

  const recoverPersistence = useCallback(async () => {
    if (pendingWrites.current > 0) return;
    pendingWrites.current += 1;
    setPersistenceBusy(true);
    try {
      publishPersistedState(await store.startSeparateArea());
      setPersistenceBlocked(false);
      setPersistenceNotice(
        'A separate save area is ready. Previous unreadable data remains preserved; new saves will not overwrite it.',
      );
    } catch {
      setPersistenceNotice(
        'Recovery could not be completed. No saved data was replaced. Free device storage and retry.',
      );
    } finally {
      pendingWrites.current -= 1;
      setPersistenceBusy(false);
    }
  }, [publishPersistedState, store]);

  const assertCurrentPricing = useCallback(() => {
    if (!catalogResult || !isCatalogResultUsable(catalogResult)) {
      throw new Error(
        'Current prices are unavailable or expired. Refresh pricing before saving or sharing an estimate.',
      );
    }
    if (new Date().toISOString().slice(0, 10) !== pricingDay) {
      setClock(Date.now());
      throw new Error('The pricing date has changed. Please tap again after the estimate updates.');
    }
  }, [catalogResult, pricingDay]);

  const setSelectedId = useCallback<Dispatch<SetStateAction<string>>>(
    (next) => {
      setRequestedId(typeof next === 'function' ? next(selectedId) : next);
      setSelectionOrigin(null);
    },
    [selectedId],
  );

  const setComparisonIds = useCallback<Dispatch<SetStateAction<string[]>>>(
    (next) =>
      setRequestedComparison((current) =>
        typeof next === 'function' ? next(effectiveComparison(catalog, current)) : next,
      ),
    [catalog],
  );

  const dismissModelNotice = useCallback(() => {
    setRequestedId(selectedId);
    setRequestedComparison(comparisonIds);
    setSelectionOrigin(null);
  }, [comparisonIds, selectedId]);

  const acceptCatalog = useCallback((result: MobileCatalogResult) => {
    setClock(Date.now());
    // The same prices keep the same object, so a quiet check that found
    // nothing new does not redraw every price on screen.
    setCatalogResult((current) =>
      current && sameCatalog(current.catalog, result.catalog)
        ? { ...result, catalog: current.catalog }
        : result,
    );
    setCatalogError(null);
    setCheckFailed(result.source === 'cache');
  }, []);

  const updateCatalog = useCallback(
    async (quiet: boolean) => {
      const request = ++refreshSequence.current;
      setChecking(true);
      if (!quiet) setRefreshing(true);
      try {
        const result = await loadMobileCatalog();
        if (request === refreshSequence.current) acceptCatalog(result);
      } catch (error) {
        if (request !== refreshSequence.current) return;
        setCheckFailed(true);
        const message = error instanceof Error ? error.message : 'Current pricing is unavailable.';
        if (catalogResult && isCatalogResultUsable(catalogResult)) {
          setCatalogResult({
            ...catalogResult,
            warning: 'Live prices could not be refreshed. Showing the last validated download.',
          });
          setCatalogError(null);
        } else {
          setCatalogResult(null);
          setCatalogError(message);
          trackOnce({ name: 'prices_unavailable' });
        }
      } finally {
        if (request === refreshSequence.current) {
          setRefreshing(false);
          setChecking(false);
        }
      }
    },
    [acceptCatalog, catalogResult],
  );
  const refreshCatalog = useCallback(() => updateCatalog(false), [updateCatalog]);

  useEffect(() => {
    // Wake at expiry (not only foreground), and at UTC midnight for date-sensitive pricing.
    const now = Date.now();
    const expiresAt = catalogResult
      ? catalogResult.refreshedAt.getTime() + MOBILE_CATALOG_MAX_AGE_MS
      : Infinity;
    const midnight = new Date(now);
    midnight.setUTCHours(24, 0, 0, 0);
    const timeout = setTimeout(
      () => {
        setClock(Date.now());
        if (catalogResult && !isCatalogResultUsable(catalogResult)) {
          setCatalogResult(null);
          setCatalogError('The last validated prices have expired. Refresh to show current estimates.');
        }
      },
      Math.max(1, Math.min(expiresAt - now, midnight.getTime() - now, 60_000)),
    );
    return () => clearTimeout(timeout);
  }, [catalogResult, clock]);

  useEffect(() => {
    let active = true;
    let answered = false;
    const request = ++refreshSequence.current;
    const current = () => active && request === refreshSequence.current;
    // Yesterday evening's prices are still good this morning: show them now and
    // replace them when the download, which can take seconds, comes back.
    void readSavedCatalog().then((saved) => {
      if (saved && !answered && current()) acceptCatalog(saved);
    });
    void loadMobileCatalog()
      .then((result) => {
        answered = true;
        if (current()) acceptCatalog(result);
      })
      .catch((error: unknown) => {
        answered = true;
        if (!current()) return;
        setCheckFailed(true);
        setCatalogError(error instanceof Error ? error.message : 'Current pricing is unavailable.');
        trackOnce({ name: 'prices_unavailable' });
      })
      .finally(() => {
        if (current()) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [acceptCatalog]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const returningToForeground =
        (appState.current === 'background' || appState.current === 'inactive') && nextState === 'active';
      appState.current = nextState;
      if (returningToForeground && (!catalogResult || !isCatalogResultUsable(catalogResult))) {
        setCatalogResult(null);
        setCatalogError('Checking current prices after returning to the app.');
        void refreshCatalog();
      } else if (
        returningToForeground &&
        catalogResult &&
        Date.now() - catalogResult.refreshedAt.getTime() > PRICE_RECHECK_MS
      ) {
        void updateCatalog(true);
      }
      if (returningToForeground) setClock(Date.now());
    });
    return () => subscription.remove();
  }, [catalogResult, refreshCatalog, updateCatalog]);

  useEffect(() => {
    let active = true;
    void store
      .load()
      .then((result) => {
        if (!active) return;
        publishPersistedState(result.state);
        restoreActiveDraft(result.state.activeDraft);
        setPersistenceNotice(result.notice);
        setPersistenceBlocked(result.blocked);
        setHydrated(true);
      })
      .catch(() => {
        if (!active) return;
        setPersistenceBlocked(true);
        setPersistenceNotice(
          'Saved data could not be loaded. The original was not overwritten. Retry storage to continue.',
        );
        setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [publishPersistedState, restoreActiveDraft, store]);

  const selected = catalog?.get(selectedId);
  const activeDraft = useMemo<ActiveDraft>(
    () => ({
      assumptions,
      batchEnabled,
      cacheEnabled,
      cacheSharePercent,
      comparisonIds: [...comparisonIds],
      pastedFields: (Object.keys(promptInputs) as PromptFieldKey[]).filter(
        (field) => promptInputs[field].mode === 'text',
      ),
      reasoningMultiplier,
      // The request, not the stand-in: a model that comes back is used again.
      selectedId: requestedId,
      // Pasted text is not kept, so its token counts have to be.
      workload: selected ? { ...workload, ...workloadForModel(selected, promptInputs, workload) } : workload,
    }),
    [
      assumptions,
      batchEnabled,
      cacheEnabled,
      cacheSharePercent,
      comparisonIds,
      promptInputs,
      reasoningMultiplier,
      requestedId,
      selected,
      workload,
    ],
  );

  useEffect(() => {
    if (!hydrated || persistenceBlocked) return;
    const timer = setTimeout(() => {
      pendingWrites.current += 1;
      void store
        .mutate((state) => ({ ...state, activeDraft }))
        .then(() => {
          setPersistenceNotice((current) =>
            current?.startsWith('Working draft not saved:') ? null : current,
          );
        })
        .catch((error: unknown) => {
          setPersistenceNotice(
            `Working draft not saved: ${error instanceof Error ? error.message : 'device storage is unavailable.'}`,
          );
        })
        .finally(() => {
          pendingWrites.current -= 1;
        });
    }, 650);
    return () => clearTimeout(timer);
  }, [activeDraft, hydrated, persistenceBlocked, store]);

  const applySharedScenario = useCallback((scenario: SharedScenario) => {
    discardNumericDrafts();
    setRequestedId(scenario.modelIds[0] ?? DEFAULT_MODEL_ID);
    setRequestedComparison([...scenario.modelIds].slice(0, 4));
    setSelectionOrigin('link');
    setWorkload({
      conversationsPerDay: scenario.conversationsPerDay,
      monthlyActiveUsers: scenario.monthlyActiveUsers,
      outputTokens: scenario.outputTokens,
      revenuePerUserPerMonth: scenario.revenuePerUserPerMonth,
      systemTokens: scenario.systemTokens,
      turns: scenario.turns,
      userTokens: scenario.userTokens,
    });
    setPromptInputs(createDefaultPromptInputs());
    setCacheEnabled(scenario.cachedInputShare > 0);
    setCacheSharePercent(scenario.cachedInputShare * 100);
    setAssumptions(readAssumptions(scenario));
    setReasoningMultiplier(scenario.reasoningMultiplier);
    setBatchEnabled(scenario.useBatchApi);
    setRestoredPasteFields([...scenario.pastedFields]);
  }, []);

  const resetScenario = useCallback(() => {
    discardNumericDrafts();
    setRequestedId(DEFAULT_MODEL_ID);
    setRequestedComparison(null);
    setSelectionOrigin(null);
    setWorkload(DEFAULT_WORKLOAD);
    setPromptInputs(createDefaultPromptInputs());
    setCacheEnabled(false);
    setCacheSharePercent(SUGGESTED_CACHE_SHARE * 100);
    setAssumptions(PLAIN_ASSUMPTIONS);
    setReasoningMultiplier(1);
    setBatchEnabled(false);
    setRestoredPasteFields([]);
  }, []);

  const applyPreset = useCallback((preset: ScenarioPreset) => {
    discardNumericDrafts();
    setWorkload({ ...preset.workload });
    setPromptInputs(createDefaultPromptInputs());
    setCacheEnabled(false);
    setCacheSharePercent(SUGGESTED_CACHE_SHARE * 100);
    setAssumptions(PLAIN_ASSUMPTIONS);
    setReasoningMultiplier(1);
    setBatchEnabled(false);
    setRestoredPasteFields([]);
  }, []);

  const saveScenario = useCallback(
    async (
      name: string,
      workloadOverride = workload,
      { replaceOldest = false, savedMonthly }: SaveOptions = {},
    ) => {
      if (savingScenario.current) return null;
      savingScenario.current = true;
      try {
        assertNumericDraftsValid();
        assertCurrentPricing();
        const scenario: SavedScenario = {
          assumptions,
          batchEnabled,
          cacheEnabled,
          cacheSharePercent,
          comparisonIds: [...comparisonIds],
          id: `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: normalizeScenarioName(name),
          pastedFields: (Object.keys(promptInputs) as PromptFieldKey[]).filter(
            (field) => promptInputs[field].mode === 'text',
          ),
          reasoningMultiplier,
          savedAt: new Date().toISOString(),
          ...(savedMonthly === undefined ? {} : { savedMonthly }),
          selectedId,
          workload: { ...workloadOverride },
        };
        const saved = await persist((state) => ({
          ...state,
          savedScenarios: addScenario(state.savedScenarios, scenario, replaceOldest),
        }));
        if (saved) trackEvent({ name: 'scenario_saved' });
        return saved ? scenario : null;
      } catch (error) {
        setPersistenceNotice(error instanceof Error ? error.message : 'This scenario could not be saved.');
        return null;
      } finally {
        savingScenario.current = false;
      }
    },
    [
      assumptions,
      batchEnabled,
      cacheEnabled,
      cacheSharePercent,
      comparisonIds,
      promptInputs,
      reasoningMultiplier,
      selectedId,
      workload,
      assertCurrentPricing,
      persist,
    ],
  );

  const restoreScenario = useCallback((scenario: SavedScenario) => {
    trackEvent({ name: 'scenario_reopened' });
    discardNumericDrafts();
    setRequestedId(scenario.selectedId);
    setRequestedComparison(scenario.comparisonIds.length > 0 ? [...scenario.comparisonIds] : null);
    setSelectionOrigin('saved');
    setWorkload({ ...scenario.workload });
    setPromptInputs(createDefaultPromptInputs());
    setCacheEnabled(scenario.cacheEnabled);
    setCacheSharePercent(scenario.cacheSharePercent);
    setAssumptions(readAssumptions(scenario.assumptions));
    setReasoningMultiplier(scenario.reasoningMultiplier);
    setBatchEnabled(scenario.batchEnabled);
    setRestoredPasteFields([...scenario.pastedFields]);
  }, []);

  const duplicateScenario = useCallback(
    async (scenario: SavedScenario, { replaceOldest = false } = {}) => {
      const duplicate = duplicateSavedScenario(
        scenario,
        `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        new Date().toISOString(),
      );
      const saved = await persist((state) => ({
        ...state,
        savedScenarios: addScenario(state.savedScenarios, duplicate, replaceOldest),
      }));
      return saved ? duplicate : null;
    },
    [persist],
  );

  const importSavedData = useCallback(
    async (incoming: SavedData) => {
      let merge: SavedDataMerge | null = null;
      const saved = await persist((state) => {
        merge = mergeSavedData(state, incoming);
        return { ...state, favorites: merge.favorites, savedScenarios: merge.savedScenarios };
      });
      return saved ? merge : null;
    },
    [persist],
  );

  const answerCaching = useCallback((answers: { history?: boolean; prompt?: boolean }) => {
    trackOnce({ name: 'estimate_changed' });
    // The questions work the share out, so a typed one no longer applies.
    setCacheEnabled(false);
    setAssumptions((current) => ({
      ...current,
      cacheReuse: cacheReuse(
        answers.history ?? reusesHistory(current.cacheReuse),
        answers.prompt ?? reusesPrompt(current.cacheReuse),
      ),
    }));
  }, []);

  // What the screens call. Presets and reopened scenarios use the plain setters.
  const changeWorkload = useCallback<Dispatch<SetStateAction<WorkloadState>>>((next) => {
    trackOnce({ name: 'estimate_changed' });
    setWorkload(next);
  }, []);
  const changePromptInputs = useCallback<Dispatch<SetStateAction<PromptInputState>>>((next) => {
    trackOnce({ name: 'estimate_changed' });
    setPromptInputs(next);
  }, []);

  const value = useMemo<LaunchStateValue>(
    () => ({
      alertRequest,
      requestAlertsFor,
      applySharedScenario,
      applyPreset,
      answerCaching,
      assumptions,
      batchEnabled,
      cacheEnabled,
      cacheSharePercent,
      catalogError,
      catalogResult:
        catalogResult && isCatalogResultUsable(catalogResult, new Date(clock)) ? catalogResult : null,
      comparisonIds,
      modelNotice,
      dismissModelNotice,
      priceCheck: catalogResult
        ? priceCheckLine({
            checking,
            failed: checkFailed,
            now: new Date(clock),
            refreshedAt: catalogResult.refreshedAt,
          })
        : null,
      clearRestoredPasteNotice: () => setRestoredPasteFields([]),
      completeOnboarding: () => persist((state) => ({ ...state, onboardingComplete: true })),
      deleteScenario: (id) =>
        persist((state) => ({
          ...state,
          savedScenarios: state.savedScenarios.filter((item) => item.id !== id),
        })),
      duplicateScenario,
      importSavedData,
      favorites,
      hydrated,
      onboardingComplete,
      persistenceNotice,
      persistenceBlocked,
      persistenceBusy,
      retryPersistence,
      recoverPersistence,
      assertCurrentPricing,
      pricingDay,
      promptInputs,
      recoverScenario: (scenario) =>
        persist((state) => ({
          ...state,
          savedScenarios: addScenario(state.savedScenarios, scenario),
        })),
      renameScenario: (id, name) =>
        persist((state) => ({
          ...state,
          savedScenarios: renameSavedScenarios(state.savedScenarios, id, name),
        })),
      reasoningMultiplier,
      restoredPasteFields,
      refreshing,
      refreshCatalog,
      resetOnboarding: () => persist((state) => ({ ...state, onboardingComplete: false })),
      resetScenario,
      restoreScenario,
      savedScenarios,
      saveScenario,
      selectedId,
      setAssumptions,
      setBatchEnabled,
      setComparisonIds,
      setPromptInputs: changePromptInputs,
      setReasoningMultiplier,
      setSelectedId,
      setWorkload: changeWorkload,
      toggleFavorite: (id) =>
        persist((state) => ({
          ...state,
          favorites: state.favorites.includes(id)
            ? state.favorites.filter((item) => item !== id)
            : [...state.favorites, id].slice(0, 100),
        })),
      setModelsWatched: (ids, watched) =>
        persist((state) => {
          const targets = new Set(ids);
          return {
            ...state,
            favorites: watched
              ? [...new Set([...state.favorites, ...ids])].slice(0, 100)
              : state.favorites.filter((id) => !targets.has(id)),
          };
        }),
      workload,
    }),
    [
      alertRequest,
      requestAlertsFor,
      applyPreset,
      applySharedScenario,
      changePromptInputs,
      changeWorkload,
      answerCaching,
      assumptions,
      batchEnabled,
      cacheEnabled,
      cacheSharePercent,
      catalogError,
      catalogResult,
      checking,
      checkFailed,
      comparisonIds,
      dismissModelNotice,
      importSavedData,
      modelNotice,
      setComparisonIds,
      setSelectedId,
      duplicateScenario,
      favorites,
      hydrated,
      onboardingComplete,
      persistenceNotice,
      persistenceBlocked,
      persistenceBusy,
      retryPersistence,
      recoverPersistence,
      assertCurrentPricing,
      pricingDay,
      persist,
      clock,
      promptInputs,
      reasoningMultiplier,
      restoredPasteFields,
      refreshing,
      refreshCatalog,
      resetScenario,
      restoreScenario,
      savedScenarios,
      saveScenario,
      selectedId,
      workload,
    ],
  );

  return <LaunchStateContext.Provider value={value}>{children}</LaunchStateContext.Provider>;
}

/**
 * Freezes what the screen below it sees while `paused`. All tabs stay mounted,
 * and without this a digit typed in Estimate also recalculates Compare, Data
 * and Learn.
 */
export function PauseLaunchState({ children, paused }: PropsWithChildren<{ paused: boolean }>) {
  const live = useLaunchState();
  const [kept, setKept] = useState(live);
  if (!paused && kept !== live) setKept(live);
  return <LaunchStateContext.Provider value={paused ? kept : live}>{children}</LaunchStateContext.Provider>;
}

export function useLaunchState(): LaunchStateValue {
  const value = useContext(LaunchStateContext);
  if (!value) throw new Error('useLaunchState must be used within LaunchStateProvider.');
  return value;
}

/** The same published file, so nothing on screen can have changed. */
function sameCatalog(a: Catalog, b: Catalog): boolean {
  return (
    a.generatedAt.getTime() === b.generatedAt.getTime() && a.sourcesLastChecked() === b.sourcesLastChecked()
  );
}

/** `null` means nobody has chosen yet; an empty list means someone cleared it. */
function effectiveComparison(catalog: Catalog | null, requested: readonly string[] | null): string[] {
  if (!catalog) return [...(requested ?? [])];
  return requested?.length === 0 ? [] : reconcileComparisonSelection(catalog, requested ?? []);
}

export function describeModelChange(
  catalog: Catalog | null,
  requestedId: string,
  requestedComparison: readonly string[] | null,
  origin: SelectionOrigin | null,
): ModelNotice | null {
  if (!catalog || !origin) return null;
  const name = (id: string) => catalog.get(id)?.displayName ?? id;
  const usedId = resolveSelectedModelId(catalog, requestedId);
  const from = usedId === requestedId ? null : name(requestedId);
  const dropped = (requestedComparison ?? [])
    .filter((id) => id !== requestedId && !isSelectableId(catalog, id))
    .map(name);
  return from || dropped.length > 0 ? { from, to: name(usedId), origin, dropped } : null;
}

/** Whether `id` names a model a person may pick: in the catalog and still sold. */
export function isSelectableId(catalog: Catalog, id: string): boolean {
  const model = catalog.get(id);
  return model !== undefined && Catalog.isSelectable(model);
}

// A saved selection can name a model its vendor has retired since it was
// saved. It is dropped like an unknown id: the row is still in the catalog as a
// record, but it is not something anyone can buy.
export function reconcileComparisonSelection(catalog: Catalog, selectedIds: readonly string[]): string[] {
  const valid = [...new Set(selectedIds)].filter((id) => isSelectableId(catalog, id)).slice(0, 4);
  if (valid.length > 0) return valid;
  return defaultComparisonSelection(catalog.selectableModels);
}

export function resolveSelectedModelId(catalog: Catalog, selectedId: string): string {
  if (isSelectableId(catalog, selectedId)) return selectedId;
  if (isSelectableId(catalog, DEFAULT_MODEL_ID)) return DEFAULT_MODEL_ID;
  return catalog.selectableModels[0]?.id ?? '';
}

export function isCatalogResultUsable(result: MobileCatalogResult, now = new Date()): boolean {
  return isMobileCatalogFresh(result.refreshedAt, now);
}
