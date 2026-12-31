import { buildInsights, monthWithoutCaching } from './insights';
import { compareModels, type Scale, type Workload } from './cost';
import { formatMoney } from './format';
import type { Model } from '../pricing/types';

const workload: Workload = { outputTokens: 900, systemTokens: 1200, turns: 5, userTokens: 300 };
const scale: Scale = { conversationsPerDay: 1000, monthlyActiveUsers: 500, revenuePerUserPerMonth: 20 };

function model(id: string, input: number, output: number): Model {
  return {
    capabilities: { reasoning: false, vision: false },
    contextWindow: 128000,
    displayName: id,
    id,
    pricing: { cacheWrite: input * 1.25, cachedInput: input * 0.2, input, output },
    provenance: { lastVerified: '2026-08-12', source: 'vendor' },
    providerId: 'test',
    status: 'current',
    tokenizer: { charsPerToken: 4, cjkCharsPerToken: 1.5, kind: 'approx' },
  };
}

describe('scenario insights', () => {
  it('returns nothing without a priced model', () => {
    expect(buildInsights([], workload, 20)).toEqual([]);
  });

  it('keeps a single-turn single-model diagnosis focused on output', () => {
    const singleTurn = { ...workload, turns: 1 };
    const rows = compareModels([model('solo', 2, 10)], singleTurn, scale);
    const insights = buildInsights(rows, singleTurn, 0);

    expect(insights.map((insight) => insight.id)).toEqual(['output-share']);
  });

  it('names input as the lever when input is most of the bill', () => {
    // Document Q&A: long passages in, a short answer out.
    const retrieval = { systemTokens: 600, userTokens: 12000, outputTokens: 200, turns: 1 };
    const rows = compareModels([model('solo', 2, 10)], retrieval, scale);
    const [first] = buildInsights(rows, retrieval, 0);

    expect(first?.id).toBe('input-share');
    expect(first?.text).toMatch(/^Input is \*\*93%\*\* of the bill/);
    expect(first?.text).not.toContain('response length');
  });

  it('explains history, caching, margin, and price spread from one scenario', () => {
    const rows = compareModels([model('lower cost', 1, 4), model('higher cost', 8, 30)], workload, scale, {
      cachedInputShare: 0.6,
    });
    const insights = buildInsights(rows, workload, 20);
    const ids = insights.map((insight) => insight.id);

    expect(ids).toEqual(
      expect.arrayContaining(['output-share', 'history-share', 'cache-savings', 'margin-spread', 'spread']),
    );
    expect(insights.find((insight) => insight.id === 'spread')?.text).toContain('exact workload');
  });

  // Claude Sonnet 5's rates on the support chatbot, 90% cached. At 2,517 chats a
  // day the tip said $3,165 while the cost card, from the same bills, said $3,166.
  it('gives the caching saving as the gap between the two bills as printed', () => {
    const sonnet = {
      ...model('sonnet', 2, 10),
      pricing: { input: 2, output: 10, cachedInput: 0.2, cacheWrite: 2.5 },
    };
    const chatbot = { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 };
    const at = (conversationsPerDay: number) => {
      const rows = compareModels(
        [sonnet],
        chatbot,
        { ...scale, conversationsPerDay },
        { cachedInputShare: 0.9 },
      );
      const tip = buildInsights(rows, chatbot, 0).find((insight) => insight.id === 'cache-savings')!.text;
      return {
        tip: /\*\*(.+)\/mo\*\*/.exec(tip)![1]!,
        without: formatMoney(monthWithoutCaching(rows[0]!)),
        bill: formatMoney(rows[0]!.scaled.perMonth),
      };
    };
    expect(at(2_517).tip).toBe('$3,166');

    const dollars = (printed: string) => Number(printed.replace(/[$,]/g, ''));
    for (let chats = 1_000; chats < 3_000; chats += 1) {
      const { tip, without, bill } = at(chats);
      expect(dollars(tip), `${chats} chats a day`).toBe(dollars(without) - dollars(bill));
    }
  });
});
