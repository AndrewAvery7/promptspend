import { render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { formatMoney } from '@/lib/engine/format';
import { compareModels } from '@/lib/engine/cost';
import { defaultSelection, scenarioScale } from '@/lib/select/default-models';
import { popularModels } from '@/lib/select/popular-models';
import { DEFAULT_SCENARIO } from '@/lib/url/scenario';
import { HomeExample } from './HomeExample';

const raw = JSON.parse(readFileSync('public/data/pricing.json', 'utf8')) as PricingCatalog;
const catalog = new Catalog(raw);
const asOf = new Date(raw.generatedAt);

describe('HomeExample', () => {
  it('shows the bills the calculator below it starts on, from the live price list', () => {
    render(<HomeExample catalog={catalog} asOf={asOf} />);
    const rows = compareModels(
      catalog.getAll(defaultSelection(catalog)),
      {
        systemTokens: DEFAULT_SCENARIO.systemTokens,
        userTokens: DEFAULT_SCENARIO.userTokens,
        outputTokens: DEFAULT_SCENARIO.outputTokens,
        turns: DEFAULT_SCENARIO.turns,
      },
      scenarioScale(DEFAULT_SCENARIO),
      { asOf },
    );
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(rows.length);
    rows.forEach((row, index) => {
      expect(items[index]).toHaveTextContent(row.model.displayName);
      expect(items[index]).toHaveTextContent(`${formatMoney(row.scaled.perMonth)}/mo`);
    });
    expect(within(items[0]!).getByText(/^CHEAPEST/)).toBeInTheDocument();
    // "No caching" read as if the models had none.
    expect(screen.getByText(/before caching or batch discounts\.$/)).toBeInTheDocument();
  });

  it('is left out rather than shown with one bill or none', () => {
    const one = new Catalog({ ...raw, models: raw.models.slice(0, 1) });
    const { container } = render(<HomeExample catalog={one} asOf={asOf} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('popularModels', () => {
  it('lists recent models still sold, no more than two from one vendor', () => {
    const models = popularModels(catalog);
    expect(models).toHaveLength(4);
    for (const model of models) {
      expect(Catalog.isSelectable(model)).toBe(true);
      expect(model.status).toBe('current');
      expect(models.filter((other) => other.providerId === model.providerId).length).toBeLessThanOrEqual(2);
    }
  });

  it('stays away when the list is short enough to read', () => {
    expect(popularModels(new Catalog({ ...raw, models: raw.models.slice(0, 10) }))).toEqual([]);
  });
});
