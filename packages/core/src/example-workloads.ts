import type { Workload } from './engine/cost';

/**
 * The example workloads, written down once: the calculator's "Start from an
 * example" buttons, the three bills on every model and comparison page, the
 * "cheapest model by job" pages and the phone app's examples all read these.
 *
 * Until 2026-12-30 the calculator had numbers of its own under the same names,
 * so "Support chatbot" was one bill there and another on every price page. The
 * app had a third set until the day after.
 *
 * Numbers and names only. The calculator loads this file with the home page,
 * whose size is capped, so the sentences the pages add live with the pages
 * (`src/lib/seo/workloads.ts`, `src/lib/seo/cheapest-pages.ts`).
 */
export interface ExampleWorkload {
  label: string;
  workload: Workload;
  conversationsPerDay: number;
}

export const EXAMPLE_WORKLOADS = {
  chatbot: {
    label: 'Support chatbot',
    workload: { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 },
    conversationsPerDay: 2_500,
  },
  summarizer: {
    label: 'Document summarizer',
    workload: { systemTokens: 200, userTokens: 12_000, outputTokens: 800, turns: 1 },
    conversationsPerDay: 1_000,
  },
  'coding-agent': {
    label: 'Coding agent',
    workload: { systemTokens: 3_000, userTokens: 1_500, outputTokens: 2_500, turns: 12 },
    conversationsPerDay: 200,
  },
  'document-search': {
    label: 'Document search (RAG)',
    workload: { systemTokens: 500, userTokens: 6_000, outputTokens: 500, turns: 1 },
    conversationsPerDay: 5_000,
  },
  classification: {
    label: 'High-volume classification',
    workload: { systemTokens: 400, userTokens: 300, outputTokens: 20, turns: 1 },
    conversationsPerDay: 100_000,
  },
} as const satisfies Record<string, ExampleWorkload>;

export type ExampleWorkloadId = keyof typeof EXAMPLE_WORKLOADS;
