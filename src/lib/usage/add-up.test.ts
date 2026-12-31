import { describe, expect, it } from 'vitest';
import pricing from '../../../public/data/pricing.json';
import { formatMoney } from '@/lib/engine/format';
import { Catalog } from '@/lib/pricing/catalog';
import type { Model, PricingCatalog } from '@/lib/pricing/types';
import { amountsThatAddUp } from './add-up';
import { checkUsage, type CheckedBill } from './check';
import { parseUsage } from './parse';
import { billReport, type BillReport } from './report';

const live = pricing as PricingCatalog;
/** Nothing in the catalog is free today, so a row that costs exactly zero needs a model of its own. */
const FREE: Model = {
  ...live.models.find((model) => model.status === 'current' && !model.specialty && !model.aliasOf)!,
  id: 'free-model',
  displayName: 'Free Model',
  capabilityIndex: undefined,
  pricing: { input: 0, output: 0 },
};
const catalog = new Catalog({ ...live, models: [...live.models, FREE] });
const asOf = new Date('2026-12-29T12:00:00Z');
const texts = (parts: number[]): string[] =>
  amountsThatAddUp(
    parts,
    parts.reduce((sum, part) => sum + part, 0),
  ).map(({ text }) => text);

/** What a reader makes of a printed amount: "under $1" adds nothing. */
const read = (text: string): number => (text.startsWith('under') ? 0 : Number(text.replace(/[$,]/g, '')));
const decimalsOf = (text: string): number => text.split('.')[1]?.length ?? 0;

/** The same bills every run: a small seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

interface Checked {
  text: string;
  bill: CheckedBill;
  report: BillReport;
}

/** Bills of two to seven models, from cents to tens of thousands of dollars; half have service tiers. */
function madeUpBills(count: number): Checked[] {
  const random = seeded(20261231);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
  const models = catalog.models.filter((model) => model.status === 'current' && !model.aliasOf);
  return Array.from({ length: count }, (_, at) => {
    const tiered = at % 2 === 1;
    const size = 10 ** (4 + random() * 5);
    const tokens = () => Math.round(random() ** 2 * size);
    const rows = Array.from({ length: 2 + Math.floor(random() * 6) }, () => {
      const { id } = random() < 0.05 ? FREE : pick(models);
      const [input, output] = [tokens() + 1, Math.round(tokens() / 4)];
      return tiered
        ? `1,${id},${pick(['default', 'incentivized-tier', 'priority'])},${input},${output}`
        : `${id},${input},${output}`;
    });
    const text = [
      tiered ? 'num_model_requests,model,service_tier,input_tokens,output_tokens' : 'model,input,output',
      ...rows,
    ].join('\n');
    const usage = parseUsage(text);
    return {
      text,
      bill: checkUsage(catalog, usage, asOf),
      report: billReport(catalog, usage, { billed: '', days: '' }, asOf),
    };
  });
}

describe('amounts that add up to their printed total', () => {
  it('gives the missing units to the rows that lost the most', () => {
    // Exact total $6,539.20. One by one: $3,960 + $2,233 + $347 = $6,540.
    expect(texts([3959.6, 2232.9, 346.7])).toEqual(['$3,959', '$2,233', '$347']);
  });

  it('prints every row to the unit of the total', () => {
    expect(texts([258, 188, 93])).toEqual(['$258', '$188', '$93']);
    expect(texts([25.675, 2, 1.15])).toEqual(['$25.67', '$2.00', '$1.15']);
    expect(texts([0.5, 0.0624])).toEqual(['$0.500', '$0.062']);
  });

  it('gives a tie to the earlier row', () => {
    expect(texts([200.5, 100.5, 100])).toEqual(['$201', '$100', '$100']);
  });

  it('keeps a free row at zero, and does not call a cheap one free', () => {
    expect(texts([500.1, 0.3, 0])).toEqual(['$500', 'under $1', '$0']);
    expect(texts([20, 0.001, 0])).toEqual(['$20.00', 'under $0.01', '$0']);
    expect(texts([0, 0])).toEqual(['$0', '$0']);
  });
});

describe('1,500 made-up bills at the catalog’s prices', () => {
  const bills = madeUpBills(1500);

  it('covers what it is meant to', () => {
    const one = (dollars: number): number => read(formatMoney(dollars));
    const off = bills.filter(({ bill }) => {
      const sum = bill.lines.reduce((total, { expected }) => total + one(expected), 0);
      return Math.abs(sum - one(bill.expected)) > 1e-9;
    });
    // Rounded one by one, as they used to be, the rows of hundreds of these miss their total.
    expect(off.length).toBeGreaterThan(300);
    expect(bills.filter(({ bill }) => bill.tiers.length > 1).length).toBeGreaterThan(300);
    expect(
      bills.filter(({ bill }) => bill.lines.some(({ expected }) => expected === 0)).length,
    ).toBeGreaterThan(20);
    expect(bills.filter(({ bill }) => bill.alternatives.length > 0).length).toBeGreaterThan(300);
  });

  it('prints rows, by model and by tier, that add up to the printed total', () => {
    const wrong: string[] = [];
    for (const { text, bill, report } of bills) {
      const total = formatMoney(bill.expected);
      expect(report.heading).toContain(total);
      const unit = 10 ** -decimalsOf(total);
      const columns = [
        { printed: report.tables[0]!.rows.map((row) => row[2]!), exact: bill.lines },
        ...report.tables
          .filter(({ caption }) => caption.includes('service tier'))
          .map(({ rows }) => ({ printed: rows.map((row) => row[1]!), exact: bill.tiers })),
      ];
      for (const { printed, exact } of columns) {
        const sum = printed.reduce((so, amount) => so + read(amount), 0);
        if (sum.toFixed(decimalsOf(total)) !== read(total).toFixed(decimalsOf(total)))
          wrong.push(`${printed.join(' + ')} is not ${total}\n${text}`);
        printed.forEach((amount, at) => {
          const { expected } = exact[at]!;
          if (Math.abs(read(amount) - expected) >= unit * (1 + 1e-6))
            wrong.push(`${amount} for ${expected}\n${text}`);
          if ((expected === 0) !== (amount === '$0')) wrong.push(`${amount} for ${expected}\n${text}`);
        });
      }
    }
    expect(wrong.length, wrong[0]).toBe(0);
  });

  it('keeps each Difference equal to the printed total less the printed cost', () => {
    let checked = 0;
    for (const { bill, report } of bills) {
      const total = read(formatMoney(bill.expected));
      const rows = report.tables.find(({ caption }) => caption.includes('one other model'))?.rows ?? [];
      for (const [, cost, difference] of rows) {
        const [now, then] = [...cost!.matchAll(/\$[\d,.]*\d/g)].map(([amount]) => total - read(amount));
        const said = [...difference!.matchAll(/\$[\d,.]*\d/g)].map(([amount]) => amount);
        // Two amounts that print alike show the exact gap instead.
        if (now! > 0) expect(said[0]).toBe(formatMoney(now!));
        if (then !== undefined && then > 0) expect(said[1]).toBe(formatMoney(then));
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('never prints a cheaper alternative as costing more than its row', () => {
    for (const { report } of bills)
      for (const [, , expected, alternative] of report.tables[0]!.rows) {
        if (expected!.startsWith('under')) continue;
        for (const [amount] of alternative!.matchAll(/\$[\d,.]*\d/g))
          expect(read(amount), `${expected} | ${alternative}`).toBeLessThanOrEqual(read(expected!));
      }
  });

  it('says "about" of the swapped total exactly when the printed amounts miss it', () => {
    let exact = 0;
    let about = 0;
    for (const { report } of bills) {
      const fact = report.facts.find((said) => said.startsWith('With each model swapped'));
      if (!fact) continue;
      const [, hedge, figure] = /come to (about )?(\$[\d,.]*\d)/.exec(fact)!;
      const sum = report.tables[0]!.rows.reduce(
        (so, [, , expected, alternative]) =>
          so + read(alternative === 'None cheaper' ? expected! : /, (\$[\d,.]*\d)/.exec(alternative!)![1]!),
        0,
      );
      expect(Math.abs(sum - read(figure!)) > 1e-9, fact).toBe(hedge !== undefined);
      if (hedge) about += 1;
      else exact += 1;
    }
    expect(Math.min(exact, about)).toBeGreaterThan(100);
  });

  it('says about a tier what the table by tier says', () => {
    let checked = 0;
    for (const { bill, report } of bills) {
      const rows = report.tables.find(({ caption }) => caption.includes('service tier'))?.rows ?? [];
      for (const [name, amount] of rows) {
        if (name === 'default' || amount === '$0') continue;
        const total = formatMoney(bill.expected);
        const facts = report.facts.join(' ');
        expect(facts).toContain(`${amount} of the ${total} is on rows OpenAI marks “${name}”`);
        const rest = read(total) - read(amount!);
        if (name === 'incentivized-tier' && rest > 0)
          expect(facts).toContain(`Without those rows the total is ${formatMoney(rest)}.`);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(300);
  });
});
