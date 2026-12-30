import type { Scale, Workload } from '@/lib/engine/cost';
import { EXAMPLE_WORKLOADS, type ExampleWorkloadId } from '@/lib/example-workloads';

/**
 * Three workloads every generated page is costed against.
 *
 * A page that shows only "$3 per 1M input tokens" makes the reader do the work
 * that the site exists to do. These turn the rate card into three monthly bills,
 * and because every page uses the same three, the numbers are comparable across
 * the whole catalog — which is the thing a rate table on a vendor's own site can
 * never give you.
 *
 * They are deliberately ordinary. Their numbers are the calculator's own
 * examples (`example-workloads.ts`), and the chatbot is also its default
 * scenario, so a visitor who goes from a model page into the calculator sees
 * the number they just read, unchanged. Inventing flattering
 * workloads to make a model look cheap would be the easiest possible way to
 * make these pages dishonest.
 */
export interface WorkloadProfile {
  id: string;
  label: string;
  /** One line under the heading: the shape of the traffic. */
  summary: string;
  /** The token counts spelled out, so the number can be checked. */
  detail: string;
  workload: Workload;
  scale: Scale;
  /** Why a batch queue, which answers within a day, cannot take this work.
   *  Absent when it can. */
  notForBatch?: string;
}

/** An example's name and numbers, with the audience a page assumes for it. */
function example(id: ExampleWorkloadId, monthlyActiveUsers: number) {
  const { label, workload, conversationsPerDay } = EXAMPLE_WORKLOADS[id];
  return {
    id,
    label,
    workload,
    scale: { conversationsPerDay, monthlyActiveUsers, revenuePerUserPerMonth: 0 },
  };
}

export const WORKLOAD_PROFILES: readonly WorkloadProfile[] = [
  {
    ...example('chatbot', 1_500),
    summary: '2,500 six-turn conversations a day',
    detail:
      'An 800-token system prompt, 400-token questions and 900-token answers, over six turns — each turn re-sending everything before it.',
    notForBatch: 'not suited to live chat',
  },
  {
    ...example('summarizer', 400),
    summary: '1,000 single-shot summaries a day',
    detail:
      'One 12,000-token document and 200 tokens of instructions in, an 800-token summary out, no conversation history. The case where input dominates the bill.',
  },
  {
    ...example('coding-agent', 120),
    summary: '200 twelve-turn sessions a day',
    detail:
      'A 3,000-token system prompt, 1,500-token instructions and 2,500-token responses over twelve turns. Long sessions are where the quadratic cost of re-sent history stops being theoretical.',
    notForBatch: 'not suited to live sessions',
  },
] as const;
