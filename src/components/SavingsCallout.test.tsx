import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { compareModels } from '@/lib/engine/cost';
import { Catalog } from '@/lib/pricing/catalog';
import { SCHEMA_VERSION, type Model, type Pricing } from '@/lib/pricing/types';
import { CostCards } from './CostCards';
import { SavingsCallout } from './SavingsCallout';

const model = (id: string, pricing: Pricing): Model => ({
  id,
  providerId: 'openai',
  displayName: id,
  status: 'current',
  contextWindow: 400_000,
  pricing,
  tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
  capabilities: { reasoning: false, vision: false },
  provenance: { source: 'vendor', lastVerified: '2026-12-29' },
});

const promo = model('Promo', { input: 2, output: 10, intro: { input: 1, output: 5, until: '2026-12-31' } });
const steady = model('Steady', { input: 1.5, output: 7 });
const dear = model('Dear', { input: 30, output: 150 });

// A million input tokens a day: the daily bill is the input rate.
const rows = (models: Model[], asOf = '2026-12-29T12:00:00Z') =>
  compareModels(
    models,
    { systemTokens: 0, userTokens: 100_000, outputTokens: 0, turns: 1 },
    { conversationsPerDay: 10, monthlyActiveUsers: 0, revenuePerUserPerMonth: 0 },
    { asOf: new Date(asOf), cachedInputShare: 0 },
  );

describe('SavingsCallout', () => {
  it('warns when the cheapest model today is not the cheapest over the year, with the date it changes', () => {
    const { container } = render(<SavingsCallout rows={rows([promo, steady])} />);
    // Promo: 3 days at $1 and 357 at $2 = $717. Steady: 360 at $1.50 = $540.
    expect(container.textContent).toBe(
      'Promo is cheaper only until its promotion ends on Dec 31, 2026. Over the next 12 months, Steady costs $177 less for this workload.',
    );
  });

  it('states a saving over the next 12 months, never twelve times a promotional month', () => {
    const { container } = render(<SavingsCallout rows={rows([promo, dear])} />);
    // Dear: 360 × $30 = $10,800, less $717. Twelve promotional months would claim $10,440.
    expect(container.textContent).toContain('saves $10,083 over the next 12 months');
  });

  it('says nothing about a promotion once it is over', () => {
    const { container } = render(<SavingsCallout rows={rows([promo, steady], '2027-01-01T00:00:00Z')} />);
    expect(container.textContent).toContain('Switching this workload from Promo to Steady');
    expect(container.textContent).not.toMatch(/promotion/i);
  });
});

const catalog = new Catalog({
  schemaVersion: SCHEMA_VERSION,
  generatedAt: '2026-12-29T07:00:00.000Z',
  providers: [{ id: 'openai', name: 'OpenAI', country: 'US' }],
  models: [promo, steady],
});

describe('CostCards during a promotion', () => {
  it('shows the end date, the price after it and a yearly figure that includes it', () => {
    const { container } = render(
      <CostCards
        rows={rows([promo, steady])}
        catalog={catalog}
        cacheEnabled={false}
        conversationsPerMonth={300}
        asOf={new Date('2026-12-29T12:00:00Z')}
      />,
    );
    const card = container.querySelector('.cost-card--today')!;
    expect(card.textContent).toMatch(/cheapest today/i);
    expect(card.textContent).toContain('Promotional price until Dec 31, 2026');
    expect(card.textContent).toContain('$60.00/mo');
    expect(card.textContent).toContain('$717 over the next 12 months');
    expect(card.textContent).not.toContain('$360');
  });
});
