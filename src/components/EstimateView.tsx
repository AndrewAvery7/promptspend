import { useCallback, useState, type ReactNode } from 'react';
import type { Catalog } from '@/lib/pricing/catalog';
import { PRICING_SCOPE } from '@/config';
import { formatCount, formatTokens } from '@/lib/engine/format';
import { ownCacheCeiling, SUGGESTED_CACHE_SHARE } from '@/lib/engine/cost';
import { LIMITS, type Scenario } from '@/lib/url/scenario';
import { MAX_PASTE_CHARS, type FieldKey, type useEstimator } from '@/state/useEstimator';
import { EstimateHero } from './EstimateHero';
import { AssumptionList, CostCards, InsightList, WarningList } from './CostCards';
import { HelpTip } from './Disclosure';
import { HomeBelow } from './HomeBelow';
import { ModelPicker } from './ModelPicker';
import { NumberBox } from './NumberBox';
import { SyncChip } from './SyncChip';
import { useAsOf } from './PromoRate';
import { SavingsCallout } from './SavingsCallout';
import { StarterPicker } from './StarterPicker';
import { MobileCostBar } from './MobileCostBar';
import { jumpTo } from './jumpTo';

type Estimator = ReturnType<typeof useEstimator>;

interface EstimateViewProps {
  catalog: Catalog;
  estimator: Estimator;
  search: string;
  onSearch: (value: string) => void;
  onToast: (message: string) => void;
  showWelcome: boolean;
  onStartTour: () => void;
  onDismissWelcome: () => void;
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

export function EstimateView({
  catalog,
  estimator,
  search,
  onSearch,
  onToast,
  showWelcome,
  onStartTour,
  onDismissWelcome,
  onOpenData,
  onFollowAlerts,
}: EstimateViewProps) {
  const { scenario, fields, rows, insights } = estimator;
  const primaryModel = catalog.get(scenario.modelIds[0] ?? '');
  const primaryTokens = primaryModel ? estimator.tokensForModel(primaryModel) : null;
  const conversationsPerMonth = scenario.conversationsPerDay * 30;
  const cacheOn = scenario.cachedInputShare > 0;
  const asOf = useAsOf();
  const { toggleModel } = estimator;
  const toggle = useCallback(
    (id: string) => {
      const result = toggleModel(id);
      if (!result.ok && result.reason) onToast(result.reason);
    },
    [toggleModel, onToast],
  );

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
            title="One conversation"
            help="Describe a single typical conversation. Scale, comparison and margin all multiply out from this."
            summary={`${formatCount(scenario.systemTokens)} instructions · ${formatCount(
              scenario.userTokens,
            )} question · ${formatCount(scenario.outputTokens)} answer · ${scenario.turns} ${
              scenario.turns === 1 ? 'turn' : 'turns'
            }`}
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
                model&apos;s cost update live as you type. Pasted text stays in your browser.
              </span>
            </p>

            {(Object.keys(FIELD_COPY) as FieldKey[]).map((key) => {
              const copy = FIELD_COPY[key];
              const state = fields[key];
              const pasted = state.mode === 'paste';
              const tokens = pasted ? (primaryTokens?.[key] ?? 0) : scenario[copy.scenarioKey];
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
                      onChange={(event) =>
                        estimator.updateNumber(copy.scenarioKey, Number(event.target.value))
                      }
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
            })}

            <div className="field">
              <div className="field__label">
                <label htmlFor="field-turns">Turns per conversation</label>
                <NumberBox
                  id="field-turns-exact"
                  label="Turns per conversation, exact number"
                  value={scenario.turns}
                  min={LIMITS.turns[0]}
                  max={LIMITS.turns[1]}
                  whole
                  unit="turns"
                  onChange={(value) => estimator.updateNumber('turns', value)}
                />
              </div>
              <input
                id="field-turns"
                type="range"
                min={1}
                max={30}
                step={1}
                value={scenario.turns}
                aria-valuetext={`${scenario.turns} ${scenario.turns === 1 ? 'turn' : 'turns'}`}
                onChange={(event) => estimator.updateNumber('turns', Number(event.target.value))}
              />
              <p className="field__note">Every turn re-sends the history — cost compounds.</p>
            </div>

            {/* Caching is off by default and lives here, in plain sight, rather
                  than switched on inside a collapsed "Advanced" section. A
                  discount the visitor never agreed to does not belong in the
                  first number they see. */}
            <div className="check-row check-row--prominent">
              <input
                id="cache-toggle"
                type="checkbox"
                checked={cacheOn}
                onChange={(event) =>
                  estimator.updateNumber('cachedInputShare', event.target.checked ? SUGGESTED_CACHE_SHARE : 0)
                }
              />
              <div>
                <label htmlFor="cache-toggle">Use prompt caching</label>
                <p className="field__note">
                  Repeated instructions are billed at the provider&apos;s lower cached rate. Starts at a{' '}
                  {Math.round(SUGGESTED_CACHE_SHARE * 100)}% cache-hit share, which is an assumption about{' '}
                  <em>your</em> traffic, and charges full price where a provider publishes no cached rate.
                </p>
                {cacheOn && (
                  <div className="field" style={{ marginTop: 10 }}>
                    <div className="field__label">
                      <label htmlFor="field-cache-share">Cache-hit share</label>
                      {/* From 1%, because 0 is the tick box above: at none there is no
                            field here to type in. */}
                      <NumberBox
                        id="field-cache-share-exact"
                        label="Cache-hit share, exact percent"
                        value={Math.round(scenario.cachedInputShare * 100)}
                        min={1}
                        max={100}
                        step={5}
                        whole
                        unit="%"
                        onChange={(value) => estimator.updateNumber('cachedInputShare', value / 100)}
                      />
                    </div>
                    <input
                      id="field-cache-share"
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={scenario.cachedInputShare}
                      aria-valuetext={`${Math.round(scenario.cachedInputShare * 100)} percent`}
                      onChange={(event) =>
                        estimator.updateNumber('cachedInputShare', Number(event.target.value))
                      }
                    />
                    <CacheCeiling scenario={scenario} />
                  </div>
                )}
              </div>
            </div>

            <details className="advanced">
              <summary>Advanced assumptions</summary>
              <div className="check-row">
                <input
                  id="batch-toggle"
                  type="checkbox"
                  checked={scenario.useBatchApi}
                  onChange={(event) => estimator.update('useBatchApi', event.target.checked)}
                />
                <div>
                  <label htmlFor="batch-toggle">Use the batch API where the provider offers one</label>
                  <p className="field__note">Typically ~50% off, for work that tolerates delay.</p>
                </div>
              </div>
              <div className="field" style={{ marginTop: 12 }}>
                <div className="field__label">
                  <label htmlFor="field-reasoning">Reasoning-token multiplier</label>
                  <NumberBox
                    id="field-reasoning-exact"
                    label="Reasoning-token multiplier, exact number"
                    value={scenario.reasoningMultiplier}
                    min={LIMITS.reasoningMultiplier[0]}
                    max={LIMITS.reasoningMultiplier[1]}
                    step={0.5}
                    unit="×"
                    onChange={(value) => estimator.update('reasoningMultiplier', value)}
                  />
                </div>
                <input
                  id="field-reasoning"
                  type="range"
                  min={1}
                  max={5}
                  step={0.5}
                  value={scenario.reasoningMultiplier}
                  aria-valuetext={`${scenario.reasoningMultiplier} times`}
                  onChange={(event) => estimator.update('reasoningMultiplier', Number(event.target.value))}
                />
                <p className="field__note">
                  Thinking models bill hidden reasoning as output. Raise this to model that.
                </p>
              </div>
            </details>
          </Step>

          {/* 3 — scale */}
          <Step
            id="panel-scale"
            titleId="scale-title"
            number={3}
            title="Traffic and revenue"
            help="A cost that looks free per request can be a five-figure line item per month."
            summary={`${formatCount(scenario.conversationsPerDay)} conversations a day`}
          >
            <div className="field">
              <div className="field__label">
                <label htmlFor="field-conv">Conversations per day</label>
                <NumberBox
                  id="field-conv-exact"
                  label="Conversations per day, exact number"
                  value={scenario.conversationsPerDay}
                  min={LIMITS.conversationsPerDay[0]}
                  max={LIMITS.conversationsPerDay[1]}
                  step={10}
                  whole
                  unit="a day"
                  onChange={(value) => estimator.updateNumber('conversationsPerDay', value)}
                />
              </div>
              <input
                id="field-conv"
                type="range"
                min={10}
                max={50000}
                step={10}
                value={scenario.conversationsPerDay}
                aria-valuetext={`${formatCount(scenario.conversationsPerDay)} conversations a day`}
                onChange={(event) =>
                  estimator.updateNumber('conversationsPerDay', Number(event.target.value))
                }
              />
            </div>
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
              asOf={asOf}
            />
            {rows.length > 1 && <SavingsCallout rows={rows} />}
          </section>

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
            <AssumptionList rows={rows} scope={PRICING_SCOPE} />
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

      <HomeBelow base={import.meta.env.BASE_URL} catalog={catalog} onOpenData={onOpenData}>
        {showWelcome && (
          <div className="welcome">
            {/* Two ways in, fastest first. An example gives a newcomer a real
                number in one press; the tour explains why the numbers behave as
                they do. */}
            <span>
              <b>First time here?</b> Pick an example workload for a first number in one tap, or take the
              60-second guided tour from prompt to side-by-side costs.
            </span>
            <button type="button" className="welcome__example" onClick={() => jumpTo('models-title')}>
              Use an example
            </button>
            <button type="button" className="welcome__start" onClick={onStartTour}>
              Take the tour
            </button>
            <button
              type="button"
              className="welcome__dismiss"
              aria-label="Dismiss the tour invitation"
              onClick={onDismissWelcome}
            >
              ✕
            </button>
          </div>
        )}
      </HomeBelow>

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
        <h2 className="panel__title" id={titleId} tabIndex={-1}>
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

/** How much of this chat could really be reused, and a warning past it. */
function CacheCeiling({ scenario }: { scenario: Scenario }) {
  const ceiling = Math.round(ownCacheCeiling(scenario) * 100);
  const over = Math.round(scenario.cachedInputShare * 100) > ceiling;
  return (
    <p className={over ? 'field__note field__note--warn' : 'field__note'} aria-live="polite">
      {scenario.turns === 1
        ? 'A single-turn chat has no history of its own to reuse.'
        : `This ${scenario.turns}-turn chat can reuse at most about ${ceiling}% from its own history.`}
      {over &&
        ' Your setting is higher, so these costs are too low unless many conversations share the same cached system prompt.'}
    </p>
  );
}

function shareLink(scenario: Scenario, onToast: (message: string) => void) {
  void navigator.clipboard
    ?.writeText(window.location.href)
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
