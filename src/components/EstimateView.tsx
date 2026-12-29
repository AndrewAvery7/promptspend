import { lazy, useCallback, useState, type ReactNode } from 'react';
import type { Catalog } from '@/lib/pricing/catalog';
import { PRICING_SCOPE, PRICING_SCOPE_WITH_TOOLS, PRIVACY_URL } from '@/config';
import { isAgentRun } from '@/lib/engine/cost';
import { formatCount, formatTokens } from '@/lib/engine/format';
import { reusesHistory, reusesPrompt } from '@/lib/pricing/caching';
import { LIMITS, shareUrl, type Scenario } from '@/lib/url/scenario';
import { MAX_PASTE_CHARS, type FieldKey, type useEstimator } from '@/state/useEstimator';
import { EstimateHero } from './EstimateHero';
import { AssumptionList, CostCards, InsightList, WarningList } from './CostCards';
import { HelpTip } from './Disclosure';
import { HomeBelow } from './BelowTheFold';
import { ModelPicker } from './ModelPicker';
import { NumberBox } from './NumberBox';
import { SyncChip } from './SyncChip';
import { useAsOf } from './PromoRate';
import { SavingsCallout } from './SavingsCallout';
import { LazyView } from './LazyView';
import { SliderField } from './SliderField';
import { StarterPicker, activeStarter } from './StarterPicker';
import { MobileCostBar } from './MobileCostBar';

type Estimator = ReturnType<typeof useEstimator>;

interface EstimateViewProps {
  catalog: Catalog;
  estimator: Estimator;
  search: string;
  onSearch: (value: string) => void;
  onToast: (message: string) => void;
  /** Opens Data & Alerts, where the editor/API story is told in full. */
  onOpenData: () => void;
  /** Opens the alerts form with these models already picked. */
  onFollowAlerts: (modelIds: readonly string[]) => void;
}

const FIELD_COPY: Record<
  FieldKey,
  {
    label: string;
    scenarioKey: 'systemTokens' | 'userTokens' | 'outputTokens';
    max: number;
    step: number;
    note?: string;
    placeholder: string;
  }
> = {
  system: {
    label: 'System prompt',
    scenarioKey: 'systemTokens',
    max: 16000,
    step: 100,
    note: 'Sent with every request. Keep it lean — or cache it.',
    placeholder: 'Paste your actual system prompt — the token count updates live…',
  },
  user: {
    label: 'User message',
    scenarioKey: 'userTokens',
    max: 16000,
    step: 50,
    placeholder: 'Paste a typical user message…',
  },
  output: {
    label: 'Model response',
    scenarioKey: 'outputTokens',
    max: 32000,
    step: 50,
    note: 'On most models a token written costs 3 to 6 times a token read.',
    placeholder: 'Paste a sample response, if you have one…',
  },
};

/** The same three boxes, as an agent run calls them. */
const AGENT_COPY: Record<FieldKey, { label: string; note?: string }> = {
  system: {
    label: 'Instructions + tools',
    note: 'Your system prompt and the tool definitions, sent at every step.',
  },
  user: { label: 'Task' },
  output: { label: 'Output per step' },
};

export function EstimateView({
  catalog,
  estimator,
  search,
  onSearch,
  onToast,
  onOpenData,
  onFollowAlerts,
}: EstimateViewProps) {
  const { scenario, fields, rows, insights } = estimator;
  const primaryModel = catalog.get(scenario.modelIds[0] ?? '');
  const primaryTokens = primaryModel ? estimator.tokensForModel(primaryModel) : null;
  /** A size as it is priced: counted from pasted text, or set by the slider. */
  const tokensOf = (key: FieldKey): number =>
    fields[key].mode === 'paste' ? (primaryTokens?.[key] ?? 0) : scenario[FIELD_COPY[key].scenarioKey];
  const conversationsPerMonth = scenario.conversationsPerDay * scenario.daysPerMonth;
  const cacheOn = scenario.cachedInputShare > 0 || scenario.cacheReuse !== 'none';
  const agent = isAgentRun(scenario);
  const asOf = useAsOf();
  const { toggleModel } = estimator;
  const toggle = useCallback(
    (id: string) => {
      const result = toggleModel(id);
      if (!result.ok && result.reason) onToast(result.reason);
    },
    [toggleModel, onToast],
  );

  const sizeField = (key: FieldKey) => {
    const copy = { ...FIELD_COPY[key], ...(agent ? AGENT_COPY[key] : {}) };
    const state = fields[key];
    const pasted = state.mode === 'paste';
    const tokens = tokensOf(key);
    const estimated = pasted && primaryTokens?.method !== 'exact';
    return (
      <div className="field" key={key}>
        <div className="field__label">
          <label htmlFor={`field-${key}`}>{copy.label}</label>
          <span className="field__controls">
            {pasted ? (
              <span className={`field__value mono${estimated ? ' field__value--estimate' : ''}`}>
                {estimated ? '≈ ' : ''}
                {formatTokens(tokens)}
                {estimated ? ' · est' : ' · raw text'}
              </span>
            ) : (
              <NumberBox
                id={`field-${key}-exact`}
                label={`${copy.label}, exact tokens`}
                value={tokens}
                min={LIMITS[copy.scenarioKey][0]}
                max={LIMITS[copy.scenarioKey][1]}
                step={copy.step}
                whole
                unit="tokens"
                onChange={(value) => estimator.updateNumber(copy.scenarioKey, value)}
              />
            )}
            <span className="mode-switch" role="group" aria-label={`${copy.label} input mode`}>
              <button
                type="button"
                aria-pressed={state.mode === 'slider'}
                onClick={() => estimator.setFieldMode(key, 'slider')}
              >
                Slider
              </button>
              <button
                type="button"
                aria-pressed={pasted}
                onClick={() => estimator.setFieldMode(key, 'paste')}
              >
                Paste text
              </button>
            </span>
          </span>
        </div>
        {!pasted ? (
          <input
            id={`field-${key}`}
            type="range"
            min={0}
            max={copy.max}
            step={copy.step}
            value={scenario[copy.scenarioKey]}
            aria-valuetext={`${formatCount(scenario[copy.scenarioKey])} tokens`}
            onChange={(event) => estimator.updateNumber(copy.scenarioKey, Number(event.target.value))}
          />
        ) : (
          <textarea
            id={`field-${key}`}
            data-clarity-mask="true"
            value={state.text}
            maxLength={MAX_PASTE_CHARS}
            placeholder={copy.placeholder}
            onChange={(event) => {
              const result = estimator.setFieldText(key, event.target.value);
              if (!result.ok && result.reason) onToast(result.reason);
            }}
          />
        )}
        {copy.note && <p className="field__note">{copy.note}</p>}
      </div>
    );
  };

  return (
    <section aria-labelledby="estimate-heading">
      <EstimateHero base={import.meta.env.BASE_URL} catalog={catalog} asOf={asOf} />

      {estimator.linkRemovals.length > 0 && (
        <p className="note note--info" role="status">
          <span>{estimator.linkRemovals.join(' ')}</span>
        </p>
      )}

      {estimator.restoredFromPaste && (
        <p className="note note--info" role="status">
          <span>
            <b>Restored from a shared link.</b> Some of these token counts were measured from a pasted prompt.
            The counts traveled; the prompt text did not — it is never put in a URL.
          </span>
        </p>
      )}

      <div className="workspace">
        <div className="workspace__inputs">
          {/* 1 — models */}
          <section className="panel" id="panel-models" aria-labelledby="models-title">
            <div className="panel__head">
              {/* `tabIndex={-1}` so "Estimate my cost" can move focus here. */}
              <h2 className="panel__title" id="models-title" tabIndex={-1}>
                1 · Models
                <HelpTip label="Models">
                  Same task, wildly different bills. Comparing before you build is the highest-leverage cost
                  decision there is.
                </HelpTip>
              </h2>
            </div>
            <div className="panel__body">
              {/* At the top of step 1 rather than in step 2, because a starter
                  sets models as well as the workload — and step 1 is where the
                  hero's button lands, so it is the first thing a newcomer sees. */}
              <StarterPicker scenario={scenario} onPick={estimator.applyStarter} />
              <ModelPicker
                catalog={catalog}
                selectedIds={scenario.modelIds}
                asOf={asOf}
                search={search}
                onSearch={onSearch}
                onToggle={toggle}
                onClear={estimator.clearModels}
              />
            </div>
          </section>

          {/* 2 — workload */}
          <Step
            id="panel-workload"
            titleId="workload-title"
            number={2}
            title={agent ? 'One agent run' : 'One conversation'}
            help={
              agent
                ? 'One run is one task, from start to finish. The agent calls the model at every step until it is done.'
                : 'Describe a single typical conversation. Scale, comparison and margin all multiply out from this.'
            }
            summary={
              agent
                ? `${scenario.turns} steps, ${formatCount(tokensOf('system') + tokensOf('user'))} tokens to start, ${formatCount(scenario.followUpTokens ?? 0)} more a step${cacheOn ? ', with caching' : ''}`
                : `${scenario.turns} ${scenario.turns === 1 ? 'turn' : 'turns'} of ${formatCount(
                    tokensOf('system') + tokensOf('user'),
                  )} tokens in, ${formatCount(tokensOf('output'))} out${cacheOn ? ', with caching' : ''}`
            }
          >
            <p className="note">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--info)"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
              </svg>
              <span>
                <b>Two ways to fill this in:</b> drag the <b>sliders</b> to sketch rough sizes, or switch a
                field to <b>Paste text</b> and drop in your real prompt — the token count and every
                model&apos;s cost update live as you type. Pasted text stays in your browser. The numbers you
                enter are kept in the page address, which Google, Microsoft, Meta, LinkedIn and Ahrefs
                receive: <a href={PRIVACY_URL}>what each one gets</a>.
              </span>
            </p>

            <div className="run-switch" role="group" aria-label="What to price">
              {[false, true].map((run) => (
                <button
                  key={String(run)}
                  type="button"
                  aria-pressed={agent === run}
                  onClick={() => estimator.setAgentRun(run)}
                >
                  {run ? 'Agent run' : 'Chat'}
                </button>
              ))}
            </div>

            {sizeField('system')}
            {sizeField('user')}
            {agent ? (
              <>
                <SliderField
                  id="field-turns"
                  label="Steps per run"
                  field="turns"
                  estimator={estimator}
                  range={[1, 50]}
                  unit="steps"
                  say={(amount) => `${amount} steps`}
                  note="One step is one model call. Every step re-sends all the steps before it."
                />
                <SliderField
                  id="field-tool-result"
                  label="Tool result per step"
                  field="followUpTokens"
                  estimator={estimator}
                  range={[0, 16000]}
                  step={100}
                  unit="tokens"
                  say={(amount) => `${amount} tokens`}
                  note="Search results, file contents, API replies."
                />
                {sizeField('output')}
                <LazyView onShown={noop}>
                  <AgentSettings estimator={estimator} />
                </LazyView>
              </>
            ) : (
              <>
                {sizeField('output')}
                <SliderField
                  id="field-turns"
                  label="Turns per conversation"
                  field="turns"
                  estimator={estimator}
                  range={[1, 30]}
                  unit="turns"
                  say={(amount) => `${amount} ${amount === '1' ? 'turn' : 'turns'}`}
                  note="Every turn re-sends the history — cost compounds."
                />
              </>
            )}

            <CachingQuestions scenario={scenario} rows={rows} onAnswer={estimator.answerCaching} />
            <Assumptions estimator={estimator} />
          </Step>

          {/* 3 — scale */}
          <Step
            id="panel-scale"
            titleId="scale-title"
            number={3}
            title="Traffic and revenue"
            help="A cost that looks free per request can be a five-figure line item per month."
            summary={`${formatCount(scenario.conversationsPerDay)} ${agent ? 'runs' : 'conversations'} a day`}
          >
            <SliderField
              id="field-conv"
              label={agent ? 'Runs per day' : 'Conversations per day'}
              field="conversationsPerDay"
              estimator={estimator}
              range={agent ? [1, 5000] : [10, 50000]}
              step={agent ? 1 : 10}
              unit="a day"
              say={(amount) => `${amount} ${agent ? 'runs' : 'conversations'} a day`}
            />
            <div className="grid-2">
              <div className="field">
                <div className="field__label">
                  <label htmlFor="field-users">Monthly active users</label>
                </div>
                <NumberBox
                  id="field-users"
                  wide
                  value={scenario.monthlyActiveUsers}
                  min={LIMITS.monthlyActiveUsers[0]}
                  max={LIMITS.monthlyActiveUsers[1]}
                  whole
                  onChange={(value) => estimator.updateNumber('monthlyActiveUsers', value)}
                />
              </div>
              <div className="field">
                <div className="field__label">
                  <label htmlFor="field-revenue">Revenue / user / mo ($)</label>
                </div>
                <NumberBox
                  id="field-revenue"
                  wide
                  value={scenario.revenuePerUserPerMonth}
                  min={LIMITS.revenuePerUserPerMonth[0]}
                  max={LIMITS.revenuePerUserPerMonth[1]}
                  step={0.5}
                  onChange={(value) => estimator.updateNumber('revenuePerUserPerMonth', value)}
                />
              </div>
            </div>
            <button type="button" className="button step__reset" onClick={estimator.reset}>
              Reset everything
            </button>
          </Step>
        </div>

        {/* results */}
        <div className="workspace__results" id="panel-results">
          <section className="panel" aria-labelledby="results-title">
            <div className="panel__head results-head">
              {/* `tabIndex={-1}` so the phone cost bar's "See all" can move focus here. */}
              <h2 className="panel__title" id="results-title" tabIndex={-1}>
                Monthly cost
              </h2>
              {/* Beside the title rather than under the last card: the column is
                  taller than a laptop screen, so the foot of it is out of sight. */}
              <div className="results-head__actions">
                <button type="button" className="button" onClick={() => shareLink(scenario, onToast)}>
                  Share <span className="visually-hidden">this estimate</span>
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={rows.length === 0}
                  onClick={() => void downloadCsv(estimator, catalog, onToast)}
                >
                  Export <span className="visually-hidden">as CSV</span>
                </button>
              </div>
              {/* Two facts, one pill: is anybody still checking, and have the
                  prices moved. What it must never do is name a date to fill
                  the space — "PRICES CHANGED <today>" on every build is the
                  loudest way to be wrong on the busiest panel of the site. */}
              <SyncChip catalog={catalog} />
            </div>
            <CostCards
              rows={rows}
              catalog={catalog}
              cacheEnabled={cacheOn}
              conversationsPerMonth={conversationsPerMonth}
              successRate={agent ? scenario.successRate : undefined}
              asOf={asOf}
            />
            {rows.length > 1 && <SavingsCallout rows={rows} agent={agent} />}
          </section>

          {agent && rows.length > 0 && (
            <LazyView onShown={noop}>
              <RunBuildUp estimator={estimator} />
            </LazyView>
          )}

          <section className="panel" aria-labelledby="insights-title">
            <div className="panel__head">
              <h2 className="panel__title" id="insights-title">
                Why these numbers
                <HelpTip label="Why these numbers">
                  Live diagnosis of your scenario — which dial is actually driving the bill.
                </HelpTip>
              </h2>
            </div>
            <WarningList rows={rows} />
            <InsightList insights={insights} />
            <AssumptionList
              rows={rows}
              scope={scenario.paidToolCalls > 0 ? PRICING_SCOPE_WITH_TOOLS : PRICING_SCOPE}
            />
          </section>

          {/* The comparison is the moment someone knows which models they care
              about, so the way to hear when those prices move sits under it. */}
          {scenario.modelIds.length > 0 && (
            <div className="actions">
              <button type="button" className="button" onClick={() => onFollowAlerts(scenario.modelIds)}>
                {scenario.modelIds.length === 1
                  ? 'Get price alerts for this model'
                  : 'Get price alerts for these models'}
              </button>
            </div>
          )}
        </div>
      </div>

      <HomeBelow base={import.meta.env.BASE_URL} catalog={catalog} onOpenData={onOpenData} />

      <MobileCostBar
        rows={rows}
        isExample={estimator.isExample}
        resultsId="panel-results"
        targetId="results-title"
      />
    </section>
  );
}

/**
 * Steps 2 and 3. A phone shows each as one line with what it is set to and an
 * Edit button, so the bill is not several screens of default settings away;
 * wider screens always show the controls (app.css, `.panel--step`).
 */
function Step({
  id,
  titleId,
  number,
  title,
  help,
  summary,
  children,
}: {
  id: string;
  titleId: string;
  number: number;
  title: string;
  help: string;
  summary: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className={`panel panel--step${open ? ' is-open' : ''}`} id={id} aria-labelledby={titleId}>
      <div className="panel__head">
        <h2 className="panel__title" id={titleId}>
          {number} · {title}
          <HelpTip label={title}>{help}</HelpTip>
        </h2>
        <p className="step__summary">{summary}</p>
        <button
          type="button"
          className="step__edit"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => setOpen((now) => !now)}
        >
          {open ? 'Done' : 'Edit'} <span className="visually-hidden">{title}</span>
        </button>
      </div>
      <div className="panel__body" id={`${id}-body`}>
        {children}
      </div>
    </section>
  );
}

/**
 * Caching is off by default and asked about here, in plain sight. A discount
 * the visitor never agreed to does not belong in the first number they see.
 */
function CachingQuestions({
  scenario,
  rows,
  onAnswer,
}: {
  scenario: Scenario;
  rows: Estimator['rows'];
  onAnswer: Estimator['answerCaching'];
}) {
  const oneTurn = scenario.turns === 1;
  const agent = isAgentRun(scenario);
  const typed = scenario.cachedInputShare > 0;
  const reads = rows.map(({ breakdown }) =>
    Math.round((breakdown.cachedTokens / Math.max(1, breakdown.inputTokens)) * 100),
  );
  const [least, most] = [Math.min(...reads), Math.max(...reads)];
  return (
    <fieldset className="check-row--prominent questions">
      <legend>Prompt caching</legend>
      <div className="check-row">
        <input
          id="cache-history"
          type="checkbox"
          checked={reusesHistory(scenario.cacheReuse)}
          onChange={(event) => onAnswer('history', event.target.checked)}
        />
        <div>
          <label htmlFor="cache-history">
            {agent ? 'Reuse the run so far?' : 'Reuse the conversation so far?'}
          </label>
          <p className="field__note">
            {oneTurn
              ? `One ${agent ? 'step' : 'turn'} has nothing to reuse yet.`
              : `Each ${agent ? 'step' : 'turn'} reads the earlier ones at the lower cached price.`}
          </p>
        </div>
      </div>
      <div className="check-row">
        <input
          id="cache-prompt"
          type="checkbox"
          checked={reusesPrompt(scenario.cacheReuse)}
          onChange={(event) => onAnswer('prompt', event.target.checked)}
        />
        <div>
          <label htmlFor="cache-prompt">
            {agent
              ? 'Are the instructions and tools shared across runs?'
              : 'Is the system prompt shared across conversations?'}
          </label>
          <p className="field__note">
            {agent ? 'Then they are' : 'Then it is'} already cached when a new one starts, if one starts every
            few minutes.
          </p>
        </div>
      </div>
      {typed && (
        <p className="field__note">
          This link assumes {Math.round(scenario.cachedInputShare * 100)}% of input comes from the cache.
          Answer either question to work it out instead.
        </p>
      )}
      {scenario.cacheReuse !== 'none' && rows.length > 0 && (
        <p className="field__note" aria-live="polite">
          {least === most ? `${most}%` : `${least}% to ${most}%`} of input comes from the cache
          {least === most ? '.' : ', depending on the model.'}
          {reusesPrompt(scenario.cacheReuse) &&
            scenario.conversationsPerDay < STEADY_PER_DAY &&
            ' With this little traffic the shared prompt often expires in between, so expect to pay more.'}
        </p>
      )}
    </fieldset>
  );
}

/** One conversation every five minutes, the shortest time a vendor keeps a cache. */
const STEADY_PER_DAY = 288;

/** What else the bill assumes, always in view; its controls load when opened. */
function Assumptions({ estimator }: { estimator: Estimator }) {
  const [opened, setOpened] = useState(false);
  const { scenario } = estimator;
  const starter = activeStarter(scenario);
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const parts = [
    scenario.retryRate > 0 ? `${percent(scenario.retryRate)} retries` : 'no retries',
    `${scenario.daysPerMonth} days a month`,
    scenario.useBatchApi
      ? 'batch prices'
      : scenario.backgroundHours > 0
        ? `answers within ${scenario.backgroundHours} hours`
        : 'answers right away',
    ...(scenario.paidToolCalls > 0 ? [`${scenario.paidToolCalls} paid tool calls`] : []),
    ...(scenario.offPeakShare > 0 ? [`${percent(scenario.offPeakShare)} off-peak`] : []),
    ...(scenario.longCache ? ['long cache'] : []),
    ...(scenario.reasoningMultiplier > 1 ? [`${scenario.reasoningMultiplier}× output for thinking`] : []),
  ];
  return (
    <details className="advanced" onToggle={(event) => event.currentTarget.open && setOpened(true)}>
      <summary>
        <span>
          Assuming {parts.join(' · ')} <u>Change</u>
        </span>
      </summary>
      {starter && (
        <p className="field__note">Our assumptions for this example, not measurements. {starter.why}</p>
      )}
      {opened && (
        <LazyView onShown={noop}>
          <MoreSettings estimator={estimator} />
        </LazyView>
      )}
    </details>
  );
}

const MoreSettings = lazy(() => import('./MoreSettings'));
const AgentSettings = lazy(() => import('./AgentSettings'));
const RunBuildUp = lazy(() => import('./RunBuildUp'));
const noop = () => undefined;

function shareLink(scenario: Scenario, onToast: (message: string) => void) {
  void navigator.clipboard
    ?.writeText(shareUrl(scenario, `${window.location.origin}${import.meta.env.BASE_URL}`))
    .then(() =>
      onToast(
        scenario.pastedFields.length > 0
          ? 'Link copied — token counts travel, your prompt text does not'
          : 'Scenario link copied',
      ),
    )
    .catch(() => onToast('Copy the address bar to share this scenario'));
}

async function downloadCsv(estimator: Estimator, catalog: Catalog, onToast: (message: string) => void) {
  if (estimator.rows.length === 0) return;
  // Fetched on the first export: most visits never make one.
  let estimateCsv;
  try {
    ({ estimateCsv } = await import('@/lib/engine/estimate-csv'));
  } catch {
    onToast('The export could not be loaded. Check your connection and try again');
    return;
  }
  const csv = estimateCsv({
    rows: estimator.rows,
    catalog,
    scenario: estimator.scenario,
    tokensFor: estimator.tokensForModel,
    pageUrl: `${window.location.origin}${window.location.pathname}`,
    now: new Date(),
  });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'promptspend-estimate.csv';
  link.click();
  URL.revokeObjectURL(url);
  onToast('CSV downloaded — workload, rates, assumptions and sources included');
}
