import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PRICING_SCOPE, PRICING_SCOPE_WITH_TOOLS } from '@/config';
import { effectivePricing, isAgentRun, type ComparisonRow } from '@/lib/engine/cost';
import {
  formatCount,
  formatDay,
  formatListPrice,
  formatMoney,
  formatPercent,
  formatShortDay,
} from '@/lib/engine/format';
import { costRange, highTurns } from '@/lib/engine/range';
import type { Catalog } from '@/lib/pricing/catalog';
import { withScheduled } from '@/lib/pricing/options';
import { reusesHistory, reusesPrompt } from '@/lib/pricing/caching';
import { isVendorChecked } from '@/lib/pricing/provenance';
import { shareUrl, type Scenario } from '@/lib/url/scenario';
import type { useEstimator } from '@/state/useEstimator';
import './budget-brief.css';

interface BudgetBriefProps {
  estimator: ReturnType<typeof useEstimator>;
  catalog: Catalog;
  onClose: () => void;
}

/** One printable page for whoever approves the spending: a range, not a single number. */
export default function BudgetBrief({ estimator, catalog, onClose }: BudgetBriefProps) {
  const { scenario, rows, tokensForModel } = estimator;
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  // `showModal` keeps Tab inside, closes on Escape and hands focus back.
  useEffect(() => dialog.current?.showModal(), []);

  const chosen = rows.find(({ model }) => model.id === picked) ?? rows.find((r) => r.isCheapestOverYear);
  if (!chosen) return null;
  const agent = isAgentRun(scenario);
  const priced = [chosen, ...rows.filter((row) => row !== chosen)].map((row) => {
    const { system, user, output } = tokensForModel(row.model);
    const workload = {
      systemTokens: system,
      userTokens: user,
      outputTokens: output,
      turns: scenario.turns,
      followUpTokens: scenario.followUpTokens,
    };
    return { row, range: costRange(row.model, workload, scenario, { ...scenario, asOf: now }) };
  });
  const { range } = priced[0]!;
  const { rise } = range;
  const step = agent ? 'step' : 'turn';
  const name = chosen.model.displayName;
  const at = (dollars: number) => `${range.high > 0 ? ((dollars / range.high) * 100).toFixed(1) : 0}%`;
  const notes = [...new Set(priced.flatMap(({ row }) => row.breakdown.assumptions))];
  const link = shareUrl(scenario, `${window.location.origin}${import.meta.env.BASE_URL}`);

  return createPortal(
    <dialog className="brief" ref={dialog} aria-labelledby="brief-title" onClose={onClose}>
      <div className="brief__bar">
        <label htmlFor="brief-model">Brief for</label>
        <select id="brief-model" value={chosen.model.id} onChange={(event) => setPicked(event.target.value)}>
          {rows.map(({ model }) => (
            <option key={model.id} value={model.id}>
              {model.displayName}
            </option>
          ))}
        </select>
        <button type="button" className="button button--primary" onClick={() => window.print()}>
          Print or save as PDF
        </button>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>
      <article className="brief__page">
        <h2 id="brief-title">AI budget brief: {name}</h2>
        <p className="brief__date">{formatDay(localDay(now))}</p>
        <p className="brief__answer">
          Likely <b>{formatMoney(range.likely)} a month</b>
          {rise && (
            <>
              {' '}
              now, and <b>{formatMoney(rise.likely)}</b> from {formatDay(rise.from)}, when the price goes up
            </>
          )}
          . Plan for anything from {formatMoney(range.low)} to {formatMoney(range.high)}.
        </p>
        <div className="brief__range" aria-hidden="true">
          <i style={{ left: at(range.low) }} />
          <b style={{ left: at(range.likely) }} />
        </div>
        <p>
          Over the next 12 months the likely bill is {formatMoney(chosen.yearAhead.total)}
          {chosen.yearAhead.promo
            ? `, counting the higher price after the promotion ends on ${formatDay(chosen.yearAhead.promo.until)}`
            : ''}
          .{range.alertAt > 0 && ` Set a spending alert at ${formatMoney(range.alertAt)} a month.`}
          {rise &&
            rise.alertUntil > 0 &&
            rise.alertUntil < range.alertAt &&
            ` That allows for the higher price. Until ${formatDay(rise.from)}, ${formatMoney(rise.alertUntil)} is enough.`}
        </p>

        <h3>The work</h3>
        <ul>
          {theWork(scenario, tokensForModel(chosen.model), agent).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>

        <h3>What it could cost a month</h3>
        <table>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Low</th>
              <th scope="col">Likely</th>
              <th scope="col">High</th>
              <th scope="col">Next 12 months</th>
            </tr>
          </thead>
          <tbody>
            {priced.map(({ row, range: r }) => (
              <tr key={row.model.id}>
                <th scope="row">{row.model.displayName}</th>
                <td>{formatMoney(r.low)}</td>
                <td>
                  {formatMoney(r.likely)}
                  {r.rise && (
                    <small>
                      {formatMoney(r.rise.likely)} from {formatShortDay(r.rise.from).replace(' ', '\u00a0')}
                    </small>
                  )}
                </td>
                <td>{formatMoney(r.high)}</td>
                <td>{formatMoney(row.yearAhead.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Low: replies 25% shorter. High: replies 50% longer, {highTurns(scenario.turns)} {step}s instead of{' '}
          {scenario.turns}
          {scenario.paidToolCalls > 0 && ', more paid tool calls to match'} and nothing read from a cache.
          Both use the lowest or highest price already announced for the next 12 months. They are what-ifs,
          not a forecast.
          {priced.length < 2 && ' Add models to the calculator to list alternatives here.'}
        </p>

        <h3>Prices used</h3>
        <ul>
          {priced.map(({ row }) => (
            <li key={row.model.id}>{priceLine(row, catalog, now)}</li>
          ))}
        </ul>

        <h3>Assumptions</h3>
        <ul>
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
          <li>{scenario.paidToolCalls > 0 ? PRICING_SCOPE_WITH_TOOLS : PRICING_SCOPE}</li>
        </ul>
        <p className="brief__source">
          Made with PromptSpend.{' '}
          <a href={link} target="_blank" rel="noopener">
            Open this estimate
          </a>{' '}
          to check or change it.
          <span className="brief__address">{link}</span>
        </p>
      </article>
    </dialog>,
    document.body,
  );
}

/** The reader's own date: late in the evening in Chicago, UTC is already tomorrow. */
const localDay = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

function theWork(
  scenario: Scenario,
  tokens: { system: number; user: number; output: number },
  agent: boolean,
): string[] {
  const count = (value: number) => `${formatCount(value)} tokens`;
  const reuse = [
    ...(reusesHistory(scenario.cacheReuse) ? [agent ? 'the run so far' : 'the conversation so far'] : []),
    ...(reusesPrompt(scenario.cacheReuse)
      ? [agent ? 'the shared instructions and tools' : 'the shared system prompt']
      : []),
  ];
  return [
    `${formatCount(scenario.conversationsPerDay)} ${agent ? 'agent runs' : 'conversations'} a day, ${scenario.daysPerMonth} days a month.`,
    agent
      ? `Each run takes ${scenario.turns} steps: ${count(tokens.system + tokens.user)} to start, ${count(scenario.followUpTokens ?? 0)} back from tools at each later step, ${count(tokens.output)} written per step.`
      : `Each conversation has ${scenario.turns} ${scenario.turns === 1 ? 'turn' : 'turns'}: ${count(tokens.system)} of system prompt, ${count(tokens.user)} per message and ${count(tokens.output)} per reply.`,
    ...(agent && scenario.successRate < 1
      ? [`${formatPercent(scenario.successRate)} of runs finish the task. The others are paid for too.`]
      : []),
    ...(scenario.paidToolCalls > 0
      ? [
          `${formatCount(scenario.paidToolCalls)} paid tool calls each, at ${formatMoney(scenario.toolCallPrice)} per 1,000.`,
        ]
      : []),
    ...(scenario.retryRate > 0 ? [`${formatPercent(scenario.retryRate)} of requests are sent again.`] : []),
    scenario.cachedInputShare > 0
      ? `${formatPercent(scenario.cachedInputShare)} of the input is read from the vendor's cache.`
      : reuse.length > 0
        ? `Read from the vendor's cache: ${reuse.join(' and ')}.`
        : 'Nothing is read from a cache.',
  ];
}

function priceLine({ model }: ComparisonRow, catalog: Catalog, now: Date) {
  const { input, output } = effectivePricing(withScheduled(model.pricing, now), now);
  const { provenance } = model;
  const source = provenance.verifiedUrl ?? catalog.provider(model)?.pricingUrl;
  const day = formatDay(provenance.lastVerified);
  return (
    <>
      {model.displayName}: {formatListPrice(input)} in and {formatListPrice(output)} out per million tokens.{' '}
      {isVendorChecked(provenance) ? 'Read on the vendor’s page' : 'Listed in a price feed'} {day}
      {source && (
        <>
          ,{' '}
          <a href={source} target="_blank" rel="noopener">
            {new URL(source).hostname}
          </a>
        </>
      )}
      .
    </>
  );
}
