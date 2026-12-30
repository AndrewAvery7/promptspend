import type { Catalog } from '@/lib/pricing/catalog';
import { priceModel, rankRows, type ComparisonRow } from '@/lib/engine/cost';
import { formatCount, formatMoney } from '@/lib/engine/format';
import { defaultSelection, scenarioScale } from '@/lib/select/default-models';
import { DEFAULT_SCENARIO } from '@/lib/url/scenario';
import { jumpTo } from './jumpTo';

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n: number) => WORDS[n] ?? String(n);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The calculator's own starting scenario and models, priced and ranked cheapest first. */
export function exampleRows(catalog: Catalog, asOf: Date): ComparisonRow[] {
  const { systemTokens, userTokens, outputTokens, turns } = DEFAULT_SCENARIO;
  return rankRows(
    catalog
      .getAll(defaultSelection(catalog))
      .map((model) =>
        priceModel(
          model,
          { systemTokens, userTokens, outputTokens, turns },
          scenarioScale(DEFAULT_SCENARIO),
          { asOf },
        ),
      ),
  );
}

/**
 * A worked answer in the home page's first screen: one ordinary chatbot, priced
 * on the models the calculator starts with.
 *
 * Nothing here is typed in. The figures are the ones the calculator below
 * shows on a first visit, from the same price list and the same sums, so the
 * card and the calculator cannot disagree. The build draws it into the page's
 * HTML with the catalog's own date (`HomeShell`); the app draws it again with
 * today's, which differs only on a day a promotion ends.
 */
export function HomeExample({ catalog, asOf }: { catalog: Catalog; asOf: Date }) {
  const rows = exampleRows(catalog, asOf);
  const most = Math.max(...rows.map((row) => row.scaled.perMonth));
  const least = rows[0]?.scaled.perMonth ?? 0;
  if (rows.length < 2 || most <= 0) return null;

  const { conversationsPerDay, turns, systemTokens, userTokens, outputTokens } = DEFAULT_SCENARIO;
  // "Very" is a claim about the figures under it, so it is made only while they bear it out.
  const spread = least > 0 && most / least < 2 ? '' : 'very ';
  return (
    <section className="example-card" aria-labelledby="example-title">
      <p className="example-card__label">
        Example · Chatbot, {formatCount(conversationsPerDay)} conversations a day
      </p>
      <h2 className="example-card__title" id="example-title">
        Same chatbot, {word(rows.length)} {spread}different bills
      </h2>
      {/* `role="list"` because `list-style: none` strips list semantics in Safari. */}
      <ul className="example-card__rows" role="list">
        {rows.map((row) => (
          <li key={row.model.id}>
            <div className="example-card__row">
              <span className="example-card__name">{row.model.displayName}</span>
              {row.isCheapest && (
                <span className="badge badge--cheapest">
                  {row.isCheapestOverYear ? 'CHEAPEST' : 'CHEAPEST TODAY'}
                </span>
              )}
              <span className="example-card__cost">
                {formatMoney(row.scaled.perMonth)}
                <small>/mo</small>
              </span>
            </div>
            <div className="example-card__track" aria-hidden="true">
              <i
                className={row.isCheapest ? 'is-cheapest' : undefined}
                style={{ width: `${((row.scaled.perMonth / most) * 100).toFixed(1)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="example-card__foot">
        {capital(word(turns))} turns each: {formatCount(systemTokens)}-token instructions,{' '}
        {formatCount(userTokens)}-token questions, {formatCount(outputTokens)}-token answers, before caching
        or batch discounts.
      </p>
      <a
        className="example-card__link"
        href="#panel-models"
        onClick={(event) => {
          if (jumpTo('models-title')) event.preventDefault();
        }}
      >
        Change these numbers <span aria-hidden="true">↓</span>
      </a>
    </section>
  );
}
