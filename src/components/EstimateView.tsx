import { PRIVATE_BOX } from '@/lib/analytics/private-box';
import { lazy, useCallback, useState, type ReactNode } from 'react';
import type { Catalog } from '@/lib/pricing/catalog';
import { isAgentRun } from '@/lib/engine/cost';
import { formatCount, formatTokens } from '@/lib/engine/format';
import { LIMITS, shareUrl, type Scenario } from '@/lib/url/scenario';
import { KIND_WORDS } from '../../packages/core/src/tokenize/estimate';
import { MAX_PASTE_CHARS, type FieldKey, type useEstimator } from '@/state/useEstimator';
import { BoxNote } from './BoxNote';
import { EstimateHero } from './EstimateHero';
import {
  CachingAndAssumptions,
  MobileCostBar,
  ResultNotes,
  SavingsCallout,
  TrafficAndRevenue,
  WaysToFillIn,
} from './BelowTheFold';
import { CostCards } from './CostCards';
import { HelpTip } from './Disclosure';
import { HomeBelowLater } from './HomeBelowLater';
import { ModelPicker } from './ModelPicker';
import { NumberBox } from './NumberBox';
import { SyncChip } from './SyncChip';
import { useAsOf } from './PromoRate';
import { LazyView } from './LazyView';
import { SliderField } from './SliderField';
import { StarterPicker } from './StarterPicker';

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
    note: 'What you tell the agent, and the list of tools it may use. Sent at every step. 1,000 tokens is about 750 English words.',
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
  const { scenario, fields, rows } = estimator;
  const [brief, setBrief] = useState(false);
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
    const kind = estimated ? primaryTokens?.kinds[key] : undefined;
    return (
      <div className="field" key={key}>
        <div className="field__label">
          <label htmlFor={`field-${key}`}>{copy.label}</label>
          <span className="field__controls">
            {pasted ? (
              <span className={`field__value mono${estimated ? ' field__value--estimate' : ''}`}>
                {estimated ? '≈ ' : ''}
                {formatTokens(tokens)}
                {estimated ? (kind ? ` · est, read as ${KIND_WORDS[kind]}` : ' · est') : ' · raw text'}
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
            {...PRIVATE_BOX}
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
        {pasted && <BoxNote />}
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
                  The same task can cost very different amounts. Compare before you build.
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
            title={agent ? 'One agent run' : 'One chat or agent run'}
            help={
              agent
                ? 'One run is one task, from start to finish. The agent calls the model at every step until it is done.'
                : 'Describe a single typical conversation. Scale, comparison and margin all multiply out from this.'
            }
            summary={
              agent
                ? `${scenario.turns} ${scenario.turns === 1 ? 'step' : 'steps'}, ${formatCount(tokensOf('system') + tokensOf('user'))} tokens to start, ${formatCount((scenario.followUpTokens ?? 0) + tokensOf('output'))} more each step${cacheOn ? ', with caching' : ''}`
                : `${scenario.turns} ${scenario.turns === 1 ? 'turn' : 'turns'} of ${formatCount(
                    tokensOf('system') + tokensOf('user'),
                  )} tokens in, ${formatCount(tokensOf('output'))} out${cacheOn ? ', with caching' : ''}`
            }
          >
            <WaysToFillIn />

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
                <LazyView onShown={noop}>
                  <AgentSettings estimator={estimator}>{sizeField('output')}</AgentSettings>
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

            <CachingAndAssumptions estimator={estimator} />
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
            <TrafficAndRevenue estimator={estimator} />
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
                <button
                  type="button"
                  className="button"
                  disabled={rows.length === 0}
                  onClick={() => setBrief(true)}
                >
                  Budget brief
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
            {brief && (
              <LazyView onShown={noop}>
                <BudgetBrief estimator={estimator} catalog={catalog} onClose={() => setBrief(false)} />
              </LazyView>
            )}
            {rows.length > 1 && <SavingsCallout rows={rows} agent={agent} />}
          </section>

          {agent && rows.length > 0 && (
            <LazyView onShown={noop}>
              <RunBuildUp estimator={estimator} />
            </LazyView>
          )}

          <ResultNotes rows={rows} scenario={scenario} />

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

      <HomeBelowLater base={import.meta.env.BASE_URL} catalog={catalog} onOpenData={onOpenData} />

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

const AgentSettings = lazy(() => import('./AgentSettings'));
const RunBuildUp = lazy(() => import('./RunBuildUp'));
const BudgetBrief = lazy(() => import('./BudgetBrief'));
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
  // Fetched on the first export: most visits never make one.
  try {
    (await import('./download-csv')).downloadCsv(estimator, catalog);
  } catch {
    onToast('The export could not be loaded. Check your connection and try again');
    return;
  }
  onToast('CSV downloaded — workload, rates, assumptions and sources included');
}
