import { sessionTokens, type Workload } from '../../packages/core/src/engine/cost';

/**
 * The three workloads every page of the site is costed against, for saying what
 * a price change means in a monthly bill. `src/lib/alerts/digest-workloads.test.ts`
 * fails if these stop matching the site's own (`src/lib/seo/workloads.ts`).
 */
export const DIGEST_WORKLOADS: readonly { label: string; conversationsPerDay: number; workload: Workload }[] =
  [
    {
      label: 'Support chatbot',
      conversationsPerDay: 2_500,
      workload: { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 },
    },
    {
      label: 'Document summarizer',
      conversationsPerDay: 1_000,
      workload: { systemTokens: 200, userTokens: 12_000, outputTokens: 800, turns: 1 },
    },
    {
      label: 'Coding agent',
      conversationsPerDay: 200,
      workload: { systemTokens: 3_000, userTokens: 1_500, outputTokens: 2_500, turns: 12 },
    },
  ];

/** Dollars for a month of 30 days at these rates, before caching or batch discounts. */
export function monthlyBill(
  profile: (typeof DIGEST_WORKLOADS)[number],
  rates: { input: number; output: number },
): number {
  const tokens = sessionTokens(profile.workload);
  const perConversation = (tokens.inputTokens * rates.input + tokens.outputTokens * rates.output) / 1_000_000;
  return perConversation * profile.conversationsPerDay * 30;
}
