import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { trackKeyEvent } from '@/lib/analytics/events';
import type { Catalog } from '@/lib/pricing/catalog';
import { cacheReuse, reusesHistory, reusesPrompt } from '@/lib/pricing/caching';
import type { Model, TokenizerSpec } from '@/lib/pricing/types';
import {
  isAgentRun,
  priceModel,
  rankRows,
  type ComparisonRow,
  type PricedRow,
  type Workload,
} from '@/lib/engine/cost';
import { defaultSelection, isSelectableId } from '@/lib/select/default-models';
import { exampleModels, type ExampleTier } from '@/lib/select/example-models';
import { estimateFromMix, scriptMix, type CharacterMix } from '../../packages/core/src/tokenize/mix';
import { countTokens } from '@/lib/tokenize/background';
import { modelsFromLink } from '@/lib/url/link-models';
import {
  DEFAULT_SCENARIO,
  FIELD_KEYS,
  LIMITS,
  MAX_MODELS,
  SCENARIO_PARAM_KEYS,
  clampField,
  decodeScenario,
  encodeScenario,
  type FieldKey,
  type Scenario,
} from '@/lib/url/scenario';

export type { FieldKey };
export type InputMode = 'slider' | 'paste';

export interface FieldState {
  mode: InputMode;
  text: string;
}

/** Token counts for one model, plus how each was arrived at. */
export interface ModelTokens {
  system: number;
  user: number;
  output: number;
  method: 'exact' | 'estimate';
  /** What each estimated paste was read as ("code"), where the model's family tells plain text from code. */
  kinds: Partial<Record<FieldKey, string>>;
}

/**
 * Enough for a very large system prompt (roughly 50,000 tokens). Text past this
 * point is not silently priced — it is refused, and the UI says so.
 */
export const MAX_PASTE_CHARS = 200_000;

/** Typing pause before the real tokenizer runs. */
const TOKENIZE_DEBOUNCE_MS = 250;

/**
 * Exact counts are cached because tokenising the same string twice is pure
 * waste — but the cache is bounded and keyed by a hash rather than by the text
 * itself. Keying by the text meant every keystroke left another full copy of
 * someone's prompt alive for the rest of the session.
 */
const EXACT_CACHE_LIMIT = 60;

function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${text.length.toString(36)}.${hash.toString(36)}`;
}

/**
 * Insert into a bounded, insertion-ordered cache, dropping the oldest entries
 * once it is full. A `Map` iterates in insertion order, so eviction is just
 * taking from the front.
 */
function remember(cache: ReadonlyMap<string, number>, key: string, value: number): Map<string, number> {
  const next = new Map(cache);
  next.delete(key);
  next.set(key, value);
  while (next.size > EXACT_CACHE_LIMIT) {
    const oldest = next.keys().next().value;
    if (oldest === undefined) break;
    next.delete(oldest);
  }
  return next;
}

/** A pasted text, measured once however many models are priced on it. */
interface MeasuredText {
  hash: string;
  mix: CharacterMix;
}

/** The line reader, once it has arrived: how much of a text is code, and the words for it. */
type Reader = typeof import('../../packages/core/src/tokenize/estimate');
type ReadMix = (text: string) => CharacterMix;

const measureText = (text: string, read: ReadMix): MeasuredText => ({
  hash: hashText(text),
  mix: read(text),
});

/** Models that share a tokenizer share a count, whichever box the text is in. */
const exactKey = (tokenizer: TokenizerSpec, text: MeasuredText): string | null =>
  tokenizer.kind === 'tiktoken' ? `${tokenizer.encoding}|${text.hash}` : null;

/** What describes the job itself, as opposed to its models, users and prices. */
const SHAPE = [
  'systemTokens',
  'userTokens',
  'outputTokens',
  'turns',
  'followUpTokens',
  'retryRate',
  'successRate',
  'paidToolCalls',
  'conversationsPerDay',
] as const;
type Shape = Pick<Scenario, (typeof SHAPE)[number]>;

const shapeOf = (scenario: Scenario): Shape =>
  Object.fromEntries(SHAPE.map((key) => [key, scenario[key]])) as unknown as Shape;

/** A middling agent to start from. Round numbers, not measurements. */
const AGENT_EXAMPLE: Shape = {
  systemTokens: 6000,
  userTokens: 500,
  outputTokens: 400,
  turns: 12,
  followUpTokens: 1500,
  retryRate: 0.1,
  successRate: 0.8,
  paidToolCalls: 0,
  conversationsPerDay: 200,
};

/** At most two and a half address-bar writes a second. */
const ADDRESS_EVERY_MS = 400;

/** This page's address with the estimate in it, and everything else that was there. */
function scenarioAddress(scenario: Scenario): string {
  const preserved = new URLSearchParams(window.location.search);
  for (const key of SCENARIO_PARAM_KEYS) preserved.delete(key);
  const extra = preserved.toString();
  return `${window.location.pathname}?${encodeScenario(scenario)}${extra ? `&${extra}` : ''}`;
}

export function useEstimator(catalog: Catalog) {
  // A shared link can name a model that has been retired since it was made. It
  // is not priced as if still sold, and `linkRemovals` says it was left out.
  const [fromLink] = useState(() => {
    const decoded = decodeScenario(window.location.search);
    return { decoded, ...modelsFromLink(catalog, decoded.modelIds) };
  });
  const [scenario, setScenario] = useState<Scenario>(() => ({
    ...fromLink.decoded,
    modelIds: fromLink.modelIds.length > 0 ? fromLink.modelIds : defaultSelection(catalog),
  }));

  /** The chat to go back to from an agent run, or the run to go back to. */
  const [parked, setParked] = useState<Shape>(() =>
    isAgentRun(scenario) ? shapeOf(DEFAULT_SCENARIO) : AGENT_EXAMPLE,
  );

  const [fields, setFields] = useState<Record<FieldKey, FieldState>>({
    system: { mode: 'slider', text: '' },
    user: { mode: 'slider', text: '' },
    output: { mode: 'slider', text: '' },
  });

  /**
   * True when the scenario arrived from a shared link that had pasted fields.
   * The counts are real; the text behind them is not ours to have.
   */
  const [restoredFromPaste] = useState(() => fromLink.decoded.pastedFields.length > 0);

  const [exactCounts, setExactCounts] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [oversized, setOversized] = useState(false);

  const models = useMemo(() => catalog.getAll(scenario.modelIds), [catalog, scenario.modelIds]);

  // Keep the address bar in step so any estimate is shareable by copying the URL.
  //
  // Only the parameters the scenario owns are rewritten. Rebuilding the whole
  // query string was destroying anything else that happened to be there — which
  // is how an emailed `?alerts=` preferences link arrived at a page that had
  // already thrown the token away.
  //
  // A single change is written at once. A slider being dragged is a change per
  // step, and Safari refuses more than 100 writes in 30 seconds, so those are
  // spaced out, with the last one always written.
  const lastWrite = useRef(-Infinity);
  useEffect(() => {
    const write = () => {
      lastWrite.current = performance.now();
      window.history.replaceState(null, '', scenarioAddress(scenario));
    };
    const wait = lastWrite.current + ADDRESS_EVERY_MS - performance.now();
    if (wait <= 0) {
      write();
      return;
    }
    const timer = window.setTimeout(write, wait);
    return () => window.clearTimeout(timer);
  }, [scenario]);

  // The reader that tells plain text from code is not in the page's first load.
  // It is fetched when there is first something pasted to read; until it lands,
  // and if it never does, a paste is estimated with the middle figure as before.
  const [reader, setReader] = useState<Reader | null>(null);
  const pasted = fields.system.text !== '' || fields.user.text !== '' || fields.output.text !== '';
  useEffect(() => {
    if (pasted && !reader) void import('../../packages/core/src/tokenize/estimate').then(setReader, () => {});
  }, [pasted, reader]);
  const read = reader?.characterMix ?? scriptMix;

  const systemText = useMemo(() => measureText(fields.system.text, read), [fields.system.text, read]);
  const userText = useMemo(() => measureText(fields.user.text, read), [fields.user.text, read]);
  const outputText = useMemo(() => measureText(fields.output.text, read), [fields.output.text, read]);
  const measured = useMemo(
    () => ({ system: systemText, user: userText, output: outputText }),
    [systemText, userText, outputText],
  );

  // Real tokenizer counts for the models that have one we can run locally.
  // Debounced, and abandoned wholesale when the inputs change again.
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const asked = new Set<string>();
      for (const model of models) {
        for (const field of FIELD_KEYS) {
          const state = fields[field];
          if (state.mode !== 'paste' || state.text.length === 0) continue;
          const key = exactKey(model.tokenizer, measured[field]);
          if (key === null || exactCounts.has(key) || asked.has(key)) continue;
          asked.add(key);
          void countTokens(state.text, model).then((result) => {
            if (cancelled || result.method !== 'exact') return;
            setExactCounts((prev) =>
              prev.get(key) === result.tokens ? prev : remember(prev, key, result.tokens),
            );
          });
        }
      }
    }, TOKENIZE_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [models, fields, measured, exactCounts]);

  const tokensForModel = useCallback(
    (model: Model): ModelTokens => {
      let method: ModelTokens['method'] = 'exact';
      const kinds: ModelTokens['kinds'] = {};
      const read = (field: FieldKey, sliderValue: number): number => {
        const state = fields[field];
        if (state.mode !== 'paste') return sliderValue;
        if (state.text.length === 0) return 0;
        const key = exactKey(model.tokenizer, measured[field]);
        const exact = key === null ? undefined : exactCounts.get(key);
        if (exact !== undefined) return exact;
        method = 'estimate';
        const kind = reader?.textKind(measured[field].mix, model.tokenizer);
        if (kind) kinds[field] = reader!.KIND_WORDS[kind];
        return estimateFromMix(measured[field].mix, model.tokenizer);
      };
      return {
        system: read('system', scenario.systemTokens),
        user: read('user', scenario.userTokens),
        output: read('output', scenario.outputTokens),
        method,
        kinds,
      };
    },
    [
      fields,
      measured,
      reader,
      exactCounts,
      scenario.systemTokens,
      scenario.userTokens,
      scenario.outputTokens,
    ],
  );

  /**
   * Mirror the counts derived from pasted text back into the scenario.
   *
   * Without this the share link carried whatever the sliders happened to say
   * while the screen showed something else entirely — the URL claimed to
   * restore the estimate and restored a different one. The counts belong to the
   * first selected model, whose tokenizer the field label refers to; the other
   * cards keep costing the text with their own tokenizer, which is the whole
   * point of the comparison.
   */
  useEffect(() => {
    const primary = models[0];
    const pasted = FIELD_KEYS.filter((field) => fields[field].mode === 'paste');
    // Deliberate, and the updater returns `prev` unchanged when nothing moved,
    // so it cannot cascade. The counts arrive from an async tokenizer and so
    // cannot be derived during render; mirroring them into the scenario is what
    // stops the share link describing a different estimate from the one on
    // screen — which is a bug this code exists to have fixed.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
    setScenario((prev) => {
      const next: Scenario = { ...prev };
      let changed = false;

      if (pasted.join(',') !== prev.pastedFields.join(',')) {
        next.pastedFields = pasted;
        changed = true;
      }
      if (primary) {
        const counts = tokensForModel(primary);
        const map = [
          ['system', 'systemTokens'],
          ['user', 'userTokens'],
          ['output', 'outputTokens'],
        ] as const;
        for (const [field, key] of map) {
          if (fields[field].mode !== 'paste') continue;
          const value = clampField(key, counts[field]);
          if (prev[key] !== value) {
            next[key] = value;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [fields, models, tokensForModel]);

  /**
   * One model's bill for the current scenario. Each model is costed against its
   * *own* tokenizer's view of the text — the same prompt really is a different
   * number of tokens per family. Shared by the cards and by Compare's "cost for
   * my workload" column, so the two cannot disagree.
   */
  const costFor = useCallback(
    (model: Model): PricedRow => {
      const tokens = tokensForModel(model);
      const workload: Workload = {
        systemTokens: tokens.system,
        userTokens: tokens.user,
        outputTokens: tokens.output,
        turns: scenario.turns,
        followUpTokens: scenario.followUpTokens,
      };
      return priceModel(model, workload, scenario, scenario);
    },
    [scenario, tokensForModel],
  );

  const rows: ComparisonRow[] = useMemo(() => {
    return rankRows(models.map(costFor));
  }, [models, costFor]);

  const update = useCallback(<K extends keyof Scenario>(key: K, value: Scenario[K]) => {
    setScenario((prev) => ({ ...prev, [key]: value }));
  }, []);

  const updateNumber = useCallback((key: keyof typeof LIMITS, value: number) => {
    setScenario((prev) => ({ ...prev, [key]: clampField(key, value) }));
  }, []);

  /** Answer one of the two caching questions. A typed hit rate gives way to it. */
  const answerCaching = useCallback((which: 'history' | 'prompt', on: boolean) => {
    setScenario((prev) => ({
      ...prev,
      cachedInputShare: 0,
      cacheReuse: cacheReuse(
        which === 'history' ? on : reusesHistory(prev.cacheReuse),
        which === 'prompt' ? on : reusesPrompt(prev.cacheReuse),
      ),
    }));
  }, []);

  /**
   * Switch between a chat and an agent run. They are different jobs, so each
   * keeps its own sizes: going back brings back what was there. A field in
   * Paste mode goes back to its slider, or the pasted text would overwrite the
   * sizes just brought back.
   */
  const setAgentRun = useCallback(
    (on: boolean) => {
      if (on === isAgentRun(scenario)) return;
      setParked(shapeOf(scenario));
      setScenario({ ...scenario, ...parked });
      setFields((prev) => ({
        system: { ...prev.system, mode: 'slider' },
        user: { ...prev.user, mode: 'slider' },
        output: { ...prev.output, mode: 'slider' },
      }));
    },
    [scenario, parked],
  );

  const toggleModel = useCallback(
    (id: string): { ok: boolean; reason?: string } => {
      let result: { ok: boolean; reason?: string } = { ok: true };
      let added = false;
      setScenario((prev) => {
        if (prev.modelIds.includes(id)) {
          return { ...prev, modelIds: prev.modelIds.filter((existing) => existing !== id) };
        }
        // Removing is always allowed; adding only what is still sold. The pickers
        // already hide retired models — this is the backstop for any path that
        // does not (a stale command-palette entry, a future control).
        if (!isSelectableId(catalog, id)) {
          result = {
            ok: false,
            reason: 'That model has been retired by its vendor and can no longer be added',
          };
          return prev;
        }
        if (prev.modelIds.length >= MAX_MODELS) {
          result = {
            ok: false,
            reason: `${MAX_MODELS} of ${MAX_MODELS} models chosen. Remove one to add another.`,
          };
          return prev;
        }
        added = true;
        return { ...prev, modelIds: [...prev.modelIds, id] };
      });
      if (added) trackKeyEvent({ name: 'model_added', model_id: id });
      return result;
    },
    [catalog],
  );

  /**
   * Empty the selection without touching anything else.
   *
   * Distinct from `reset`, which also throws away the workload, the scale and
   * any pasted text. Wanting to try four different models is not wanting to
   * start over — and with a 69-model list behind a scroll box, unticking four
   * boxes you have to find first is a genuinely tedious way to do it.
   */
  const clearModels = useCallback(() => {
    setScenario((prev) => (prev.modelIds.length === 0 ? prev : { ...prev, modelIds: [] }));
  }, []);

  /**
   * Load an example workload ("Start from an example") in one step.
   *
   * One state update rather than several, so the address bar and the cards move
   * once, together.
   *
   * Every field is put back on its slider (the pasted text is kept, just not
   * used). Otherwise a field left in Paste mode would win: the mirror effect
   * above would copy the pasted text's count straight back over the example's
   * number, and the visitor would pick "Coding assistant" and see nothing move.
   *
   * Models change only when at least two of the suggestions are still sold:
   * swapping a four-model comparison for a single card is a worse starting
   * point than keeping what the visitor already had. An example brings its own
   * caching, retries and working days, and says so beside them; anything it does
   * not name goes back to the plain setting. The reasoning multiplier stays: it
   * describes the visitor's models, not the kind of app.
   */
  const applyStarter = useCallback(
    (starter: { set: Partial<Scenario>; vendors: readonly string[]; tier: ExampleTier }) => {
      const suggested = exampleModels(catalog, starter.vendors, starter.tier).slice(0, MAX_MODELS);
      setScenario((prev) => ({
        ...DEFAULT_SCENARIO,
        monthlyActiveUsers: prev.monthlyActiveUsers,
        revenuePerUserPerMonth: prev.revenuePerUserPerMonth,
        reasoningMultiplier: prev.reasoningMultiplier,
        ...starter.set,
        modelIds: suggested.length >= 2 ? suggested : prev.modelIds,
      }));
      setFields((prev) =>
        FIELD_KEYS.every((field) => prev[field].mode === 'slider')
          ? prev
          : {
              system: { ...prev.system, mode: 'slider' },
              user: { ...prev.user, mode: 'slider' },
              output: { ...prev.output, mode: 'slider' },
            },
      );
    },
    [catalog],
  );

  const setFieldMode = useCallback((field: FieldKey, mode: InputMode) => {
    setFields((prev) => ({ ...prev, [field]: { ...prev[field], mode } }));
  }, []);

  const setFieldText = useCallback((field: FieldKey, text: string): { ok: boolean; reason?: string } => {
    if (text.length > MAX_PASTE_CHARS) {
      setOversized(true);
      setFields((prev) => ({ ...prev, [field]: { ...prev[field], text: text.slice(0, MAX_PASTE_CHARS) } }));
      return {
        ok: false,
        reason: `Trimmed to ${MAX_PASTE_CHARS.toLocaleString()} characters — paste a representative sample instead`,
      };
    }
    setOversized(false);
    setFields((prev) => ({ ...prev, [field]: { ...prev[field], text } }));
    return { ok: true };
  }, []);

  const reset = useCallback(() => {
    setScenario({ ...DEFAULT_SCENARIO, modelIds: defaultSelection(catalog) });
    setParked(AGENT_EXAMPLE);
    setFields({
      system: { mode: 'slider', text: '' },
      user: { mode: 'slider', text: '' },
      output: { mode: 'slider', text: '' },
    });
    setExactCounts(new Map());
    setOversized(false);
  }, [catalog]);

  /** Nothing changed yet: the page is still showing its own example. */
  const isExample = useMemo(() => {
    const untouched = { ...DEFAULT_SCENARIO, modelIds: defaultSelection(catalog) };
    return encodeScenario(scenario) === encodeScenario(untouched);
  }, [catalog, scenario]);

  const hasPastedText = FIELD_KEYS.some((f) => fields[f].mode === 'paste' && fields[f].text.length > 0);

  return {
    scenario,
    fields,
    models,
    rows,
    oversized,
    isExample,
    /** A shared link brought counts from someone else's prompt, not the text. */
    restoredFromPaste: restoredFromPaste && !hasPastedText,
    /** What the link named that could not be shown, in plain sentences. */
    linkRemovals: fromLink.removed,
    update,
    updateNumber,
    answerCaching,
    setAgentRun,
    toggleModel,
    clearModels,
    applyStarter,
    setFieldMode,
    setFieldText,
    tokensForModel,
    costFor,
    reset,
  };
}
