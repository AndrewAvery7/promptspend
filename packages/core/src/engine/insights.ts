import { isAgentRun, type ComparisonRow, type Workload } from './cost';
import { formatMoney, formatPercent, printedGap } from './format';

export interface Insight {
  id: string;
  /** Short sentence with `**bold**` spans for the numbers that matter. */
  text: string;
  /** Learn module this insight is teaching, if any. */
  learnId?: string;
}

/**
 * A month of the same work with caching off. The cost card and the tip both
 * read it here: two sums that differ in the last binary digit can print a
 * dollar apart.
 */
export const monthWithoutCaching = ({
  breakdown,
  scaled,
}: Pick<ComparisonRow, 'breakdown' | 'scaled'>): number =>
  scaled.perMonth + breakdown.cacheSavings * (scaled.perMonth / breakdown.total || 0);

/**
 * Live diagnosis of the current scenario: which dial is actually driving the
 * bill. Every claim is derived from the same numbers on screen, so a reader can
 * always check the arithmetic against the cards.
 */
export function buildInsights(
  rows: readonly ComparisonRow[],
  workload: Workload,
  revenuePerUser: number,
  /** The app writes figures the way the phone's region does. */
  write: { money: typeof formatMoney; percent: typeof formatPercent; times: (value: number) => string } = {
    money: formatMoney,
    percent: formatPercent,
    times: (value) => value.toFixed(1),
  },
): Insight[] {
  const cheapest = rows[0];
  if (!cheapest) return [];
  const priciest = rows[rows.length - 1];
  const insights: Insight[] = [];
  const { breakdown } = cheapest;

  if (breakdown.total > 0) {
    const outputShare = breakdown.outputCost / breakdown.total;
    const toolShare = breakdown.toolCost / breakdown.total;
    const inputShare = (breakdown.inputCost + breakdown.cacheWriteCost) / breakdown.total;
    // Whichever part costs most is the lever. Saying "response length" whatever
    // the split pointed a retrieval workload, mostly input, at the wrong dial.
    insights.push(
      toolShare > Math.max(inputShare, outputShare)
        ? {
            id: 'tool-share',
            text: `Paid tool calls are **${write.percent(toolShare)}** of the bill on ${cheapest.model.displayName}, so making fewer saves the most.`,
          }
        : outputShare >= inputShare
          ? {
              id: 'output-share',
              learnId: 'output-costs-more',
              text: `Output is **${write.percent(outputShare)}** of the bill on ${cheapest.model.displayName}, so shorter answers save the most.`,
            }
          : {
              id: 'input-share',
              learnId: workload.turns > 1 ? 'history-compounds' : 'output-costs-more',
              text: `Input is **${write.percent(inputShare)}** of the bill on ${cheapest.model.displayName}, so sending less saves the most.`,
            },
    );
  }

  if (workload.turns > 1 && breakdown.inputTokens > 0) {
    const historyShare = breakdown.historyTokens / breakdown.inputTokens;
    insights.push({
      id: 'history-share',
      learnId: 'history-compounds',
      text: `Re-sent history is **${write.percent(historyShare)}** of input tokens at ${workload.turns} ${isAgentRun(workload) ? 'steps. Long runs cost more with every step' : 'turns. Long conversations cost more with every turn'}.`,
    });
  }

  if (breakdown.cacheSavings > 0) {
    // The gap between the two bills as printed, as on the cost card: worked out
    // from the exact figures it read $3,165 beside the card's $3,166.
    const monthlySaving = printedGap(monthWithoutCaching(cheapest), cheapest.scaled.perMonth);
    insights.push({
      id: 'cache-savings',
      learnId: 'caching-and-batching',
      text: `The cache assumption saves **${write.money(monthlySaving)}/mo** on ${cheapest.model.displayName} alone — real caching is a config change, not a rewrite.`,
    });
  }

  if (revenuePerUser > 0 && priciest && priciest !== cheapest) {
    const low = cheapest.scaled.margin;
    const high = priciest.scaled.margin;
    if (low !== null && high !== null) {
      insights.push({
        id: 'margin-spread',
        text: `At ${write.money(revenuePerUser)}/user: ${cheapest.model.displayName} leaves a **${write.percent(low)}** margin, ${priciest.model.displayName} leaves **${write.percent(high)}**. Model choice *is* your margin.`,
      });
    }
  }

  if (priciest && priciest !== cheapest && priciest.multipleOfCheapest !== null) {
    insights.push({
      id: 'spread',
      learnId: 'price-spread',
      text: `${priciest.model.displayName} costs **${write.times(priciest.multipleOfCheapest)}×** what ${cheapest.model.displayName} does for this exact workload.`,
    });
  }

  return insights;
}
